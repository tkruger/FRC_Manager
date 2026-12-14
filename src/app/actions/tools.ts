"use server";

import { z } from "zod";
import { acceptPhotoUrl, deletePhotoQuietly } from "@/lib/photos";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { ToolSpace, ToolCondition } from "@/generated/prisma";
import { plainArgs } from "@/lib/action-args";
import { allocateToolTags } from "@/lib/tool-tags";
import { canEditTools, cleanGroupName, MAX_UNITS, TOOL_CONDITIONS, TOOL_TYPE_VALUES, UNAVAILABLE_CONDITIONS } from "@/lib/tools/folders";
import { resolveHomeText } from "@/lib/locations-server";
import { findGroupByName, findOrCreateGroup, GROUP_COPIED_SELECT, refreshArchived, unitCopies } from "@/lib/tools/groups";

// Every physical tool is its own record (a unit) in a tool group: "two drills" = two Tool rows in
// the Cordless drill group, each with its own asset tag, condition, checkouts and barcode. The
// group holds the name, folder, certification, maintenance interval, cost and photo
// (tool-groups.ts edits those).

type Result = { success: boolean; error?: string };

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const SPACES = ["SHOP_ONLY", "TRAVELS_TO_COMPETITION", "COMPETITION_ONLY"] as const;

/** What each unit has of its own */
const UnitSchema = z.object({
  manufacturer: text(300),
  model:        text(300),
  serialNumber: text(300),
  assetTag:     text(40),
  homeLocation: text(300),
  space:        z.enum(SPACES).default("SHOP_ONLY"),
  condition:    z.enum(TOOL_CONDITIONS).default("GOOD"),
  notes:        text(5000),
});

/** A new group's settings, from the Add tool form */
const NewGroupSchema = z.object({
  name:                    z.string().trim().min(1).max(300),
  toolType:                z.enum(TOOL_TYPE_VALUES).optional(),
  subcategoryId:           text(100),
  description:             text(5000),
  requiresCertification:   z.boolean().default(false),
  certificationName:       text(300),
  maintenanceIntervalDays: z.coerce.number().int().min(1).max(3650).optional(),
  replacementCost:         z.coerce.number().min(0).max(1_000_000).optional(),
});

const field = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v !== "" ? v : undefined;
};

function parseUnit(f: FormData) {
  return UnitSchema.safeParse({
    manufacturer: field(f, "manufacturer"), model: field(f, "model"), serialNumber: field(f, "serialNumber"),
    assetTag: field(f, "assetTag"), homeLocation: field(f, "homeLocation"),
    space: field(f, "space"), condition: field(f, "condition"), notes: field(f, "notes"),
  });
}

async function tagInUse(teamId: string, tag: string, exceptToolId?: string) {
  return !!await prisma.tool.findFirst({
    where:  { teamId, assetTag: { equals: tag, mode: "insensitive" }, ...(exceptToolId ? { id: { not: exceptToolId } } : {}) },
    select: { id: true },
  });
}

/** A sub-category id from a form, if it's the team's and in that folder */
async function validSubcategory(teamId: string, toolType: string, id: string | undefined) {
  if (!id) return null;
  const sub = await prisma.toolSubcategory.findFirst({ where: { id, teamId, toolType: toolType as never }, select: { id: true } });
  return sub?.id ?? null;
}

function refreshTools(...paths: string[]) {
  revalidatePath("/tools", "layout");
  // Where tools live and what they're called show on the Packing tab too
  revalidatePath("/packing", "layout");
  for (const p of paths) revalidatePath(p);
}

/**
 * Add tools. The form picks an existing group (`groupId`) or names one (`name`: an existing group
 * with that name is used, otherwise a new group is made from the group fields: toolType,
 * subcategoryId, description, requiresCertification, certificationName, maintenanceIntervalDays,
 * replacementCost). Unit fields: count, assetTag, manufacturer, model, serialNumber, homeLocation,
 * space, condition, notes, imageUrl. Any member can add tools.
 */
export async function createToolAction(
  _prev: { success: boolean; error?: string; created?: number; groupId?: string } | null,
  formData: FormData
): Promise<{ success: boolean; error?: string; created?: number; groupId?: string }> {
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  const teamId = session.user.teamId;

  const unit = parseUnit(formData);
  if (!unit.success) return { success: false, error: "Check the tool's details." };
  const u = unit.data;
  const count = Math.min(MAX_UNITS, Math.max(1, parseInt(String(formData.get("count") ?? ""), 10) || 1));

  // The group: picked, or named (new or existing)
  let groupId = field(formData, "groupId");
  let newGroup = false;
  if (groupId) {
    const g = await prisma.toolGroup.findFirst({ where: { id: groupId, teamId }, select: { id: true } });
    if (!g) return { success: false, error: "That tool group is gone. Pick another." };
  } else {
    const parsed = NewGroupSchema.safeParse({
      name: field(formData, "name") ?? "", toolType: field(formData, "toolType"), subcategoryId: field(formData, "subcategoryId"),
      description: field(formData, "description"), requiresCertification: formData.get("requiresCertification") === "on",
      certificationName: field(formData, "certificationName"), maintenanceIntervalDays: field(formData, "maintenanceIntervalDays"),
      replacementCost: field(formData, "replacementCost"),
    });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.path[0] === "name" ? "Give the tool a name." : "Check the tool's details." };
    const d = parsed.data;
    // A name the team already has joins that group (its own settings stay); a new group needs a folder
    const existing = await findGroupByName(prisma, teamId, d.name);
    if (!existing && !d.toolType) return { success: false, error: "Choose a folder for the new tool group." };
    if (!existing && d.requiresCertification && !d.certificationName) return { success: false, error: "Name the certification it needs." };
    const toolType = d.toolType ?? "OTHER";
    const res = existing ? { id: existing.id, created: false } : await findOrCreateGroup(prisma, teamId, {
      name: d.name, toolType, subcategoryId: await validSubcategory(teamId, toolType, d.subcategoryId),
      description: d.description ?? null, requiresCertification: d.requiresCertification,
      certificationName: d.requiresCertification ? d.certificationName ?? null : null,
      maintenanceIntervalDays: d.maintenanceIntervalDays ?? null, replacementCost: d.replacementCost ?? null,
    });
    groupId = res.id;
    newGroup = res.created;
  }

  // A typed tag is used as-is for one tool, or as a prefix (TAG-1, TAG-2…) for several;
  // a blank tag gets the next TOOL-#### numbers.
  let tags: string[];
  if (u.assetTag) {
    tags = count === 1 ? [u.assetTag] : Array.from({ length: count }, (_, i) => `${u.assetTag}-${i + 1}`);
    for (const tag of tags) {
      if (await tagInUse(teamId, tag)) {
        if (newGroup) await prisma.toolGroup.deleteMany({ where: { id: groupId, tools: { none: {} } } });
        return { success: false, error: `Asset tag "${tag}" is already used by another tool.` };
      }
    }
  } else {
    tags = await allocateToolTags(prisma, teamId, count);
  }

  // Only photos uploaded to the app (not any address on the internet). A group without a photo
  // takes it; otherwise it's these tools' own.
  const imageUrl = await acceptPhotoUrl(formData.get("imageUrl"), teamId);
  const group = await prisma.toolGroup.findUniqueOrThrow({ where: { id: groupId }, select: { ...GROUP_COPIED_SELECT, image: true } });
  let unitImage: string | null = null;
  if (imageUrl) {
    if (!group.image) await prisma.toolGroup.update({ where: { id: groupId }, data: { image: imageUrl } });
    else if (imageUrl !== group.image) unitImage = imageUrl;
  }

  // A home that names a location (Shelf A, Red toolbox › Drawer 2) links to it
  const home = await resolveHomeText(prisma, teamId, u.homeLocation);
  await prisma.tool.createMany({
    data: tags.map((assetTag) => ({
      teamId, groupId: groupId!, ...unitCopies(group),
      manufacturer: u.manufacturer, model: u.model, serialNumber: u.serialNumber, assetTag,
      ...home, space: u.space as ToolSpace, condition: u.condition as ToolCondition,
      notes: u.notes, image: unitImage,
    })),
  });
  // An archived group (every tool retired) is back in use now that it has tools again
  await refreshArchived(prisma, groupId!);

  refreshTools(`/tools/groups/${groupId}`);
  return { success: true, created: tags.length, groupId };
}

/** A tool's own photo (null: show the group's) */
export async function updateToolImageAction(
  toolId: string,
  imageUrl: string | null
): Promise<{ success: boolean }> {
  plainArgs(toolId, imageUrl);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false };

  const image = await acceptPhotoUrl(imageUrl, session.user.teamId);
  if (imageUrl && !image) return { success: false };

  const before = await prisma.tool.findFirst({ where: { id: toolId, teamId: session.user.teamId }, select: { image: true, groupId: true } });
  if (!before) return { success: false };
  await prisma.tool.update({
    where: { id: toolId, teamId: session.user.teamId },
    data:  { image },
  });
  // The old photo isn't needed any more
  if (before.image && before.image !== image) await deletePhotoQuietly(before.image);

  refreshTools(`/tools/${toolId}`, `/tools/groups/${before.groupId}`);
  return { success: true };
}

/**
 * Edit one tool: its own fields (manufacturer, model, serialNumber, assetTag, homeLocation, space,
 * condition, notes). With `groupId` set to another group, it also moves there.
 */
export async function updateToolAction(
  toolId: string,
  _prev: { success: boolean; error?: string } | null,
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  plainArgs(toolId);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  if (!canEditTools(session.user.roles)) return { success: false, error: "Not authorized." };
  const teamId = session.user.teamId;

  const parsed = parseUnit(formData);
  if (!parsed.success) return { success: false, error: "Check the tool's details." };
  const d = parsed.data;

  const existing = await prisma.tool.findFirst({ where: { id: toolId, teamId }, select: { assetTag: true, groupId: true } });
  if (!existing) return { success: false, error: "Tool not found." };

  // Every tool keeps a tag; clearing it assigns the next TOOL-#### number
  const assetTag = d.assetTag || existing.assetTag || (await allocateToolTags(prisma, teamId, 1))[0];
  if (assetTag !== existing.assetTag && await tagInUse(teamId, assetTag, toolId)) {
    return { success: false, error: `Asset tag "${assetTag}" is already used by another tool.` };
  }

  const home = await resolveHomeText(prisma, teamId, d.homeLocation);
  await prisma.tool.update({
    where: { id: toolId, teamId },
    data: {
      manufacturer: d.manufacturer ?? null, model: d.model ?? null, serialNumber: d.serialNumber ?? null, assetTag,
      ...home, space: d.space as ToolSpace, condition: d.condition as ToolCondition,
      notes: d.notes ?? null,
    },
  });

  const target = field(formData, "groupId");
  if (target && target !== existing.groupId) {
    const res = await moveUnit(teamId, toolId, existing.groupId, target);
    if (!res.success) return res;
  }

  refreshTools(`/tools/${toolId}`, `/tools/groups/${existing.groupId}`);
  return { success: true };
}

/** Move a unit to another of the team's groups (it takes that group's settings) */
async function moveUnit(teamId: string, toolId: string, fromGroupId: string, toGroupId: string): Promise<Result> {
  const to = await prisma.toolGroup.findFirst({ where: { id: toGroupId, teamId }, select: { ...GROUP_COPIED_SELECT, id: true } });
  if (!to) return { success: false, error: "That tool group is gone. Pick another." };
  await prisma.tool.update({ where: { id: toolId }, data: { groupId: to.id, ...unitCopies(to) } });
  await refreshArchived(prisma, to.id);
  await refreshArchived(prisma, fromGroupId);
  revalidatePath(`/tools/groups/${to.id}`);
  return { success: true };
}

/** Move one tool to another group ("This one is really a Torque wrench") */
export async function moveToolToGroupAction(toolId: string, groupId: string): Promise<Result> {
  plainArgs(toolId, groupId);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  if (!canEditTools(session.user.roles)) return { success: false, error: "Not authorized." };
  const tool = await prisma.tool.findFirst({ where: { id: toolId, teamId: session.user.teamId }, select: { groupId: true } });
  if (!tool) return { success: false, error: "Tool not found." };
  if (tool.groupId === groupId) return { success: true };
  const res = await moveUnit(session.user.teamId, toolId, tool.groupId, groupId);
  if (res.success) refreshTools(`/tools/${toolId}`, `/tools/groups/${tool.groupId}`);
  return res;
}

/** Move one tool to a new group with this name, in the same folder as its current one */
export async function moveToolToNewGroupAction(toolId: string, name: string): Promise<Result & { groupId?: string }> {
  plainArgs(toolId, name);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  if (!canEditTools(session.user.roles)) return { success: false, error: "Not authorized." };
  const teamId = session.user.teamId;
  const clean = cleanGroupName(String(name ?? ""));
  if (!clean || clean.length > 300) return { success: false, error: "Give the group a name." };
  const tool = await prisma.tool.findFirst({
    where:  { id: toolId, teamId },
    select: { groupId: true, group: { select: { toolType: true, subcategoryId: true, requiresCertification: true, certificationName: true, maintenanceIntervalDays: true, replacementCost: true } } },
  });
  if (!tool) return { success: false, error: "Tool not found." };
  // A new group starts with the old one's settings (an existing one keeps its own)
  const { id } = await findOrCreateGroup(prisma, teamId, { name: clean, ...tool.group });
  if (id === tool.groupId) return { success: true, groupId: id };
  const res = await moveUnit(teamId, toolId, tool.groupId, id);
  if (res.success) refreshTools(`/tools/${toolId}`, `/tools/groups/${tool.groupId}`);
  return { ...res, groupId: id };
}

export async function checkoutToolAction(
  toolId: string,
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  plainArgs(toolId);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };

  const tool = await prisma.tool.findFirst({
    where:   { id: toolId, teamId: session.user.teamId, retired: false },
    include: { group: { select: { id: true, name: true, requiresCertification: true, certificationName: true } } },
  });
  if (!tool) return { success: false, error: "Tool not found." };
  const name = tool.group.name;
  if (UNAVAILABLE_CONDITIONS.includes(tool.condition)) {
    return { success: false, error: `This ${name} is ${tool.condition.replace(/_/g, " ").toLowerCase()}.` };
  }

  const open = await prisma.toolCheckout.findFirst({
    where:  { toolId, returnedAt: null },
    select: { user: { select: { name: true } } },
  });
  if (open) return { success: false, error: `This ${name} (${tool.assetTag}) is already checked out by ${open.user.name}.` };

  // Certification check (the group's setting covers every unit)
  if (tool.group.requiresCertification && tool.group.certificationName) {
    const cert = await prisma.userCertification.findFirst({
      where: { userId: session.user.id, certName: tool.group.certificationName, status: "ACTIVE" },
    });
    if (!cert) return { success: false, error: `You need "${tool.group.certificationName}" certification to check out this tool.` };
  }

  const expectedReturn = formData.get("expectedReturn") as string;
  await prisma.toolCheckout.create({
    data: {
      toolId,
      userId:         session.user.id,
      intendedUse:    formData.get("intendedUse") as string || null,
      expectedReturn: expectedReturn ? new Date(expectedReturn) : new Date(Date.now() + 7 * 86400000),
    },
  });

  refreshTools(`/tools/${toolId}`, `/tools/groups/${tool.group.id}`);
  return { success: true };
}

export async function checkinToolAction(
  checkoutId: string,
  condition: string
): Promise<{ success: boolean }> {
  plainArgs(checkoutId, condition);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false };
  if (!(TOOL_CONDITIONS as readonly string[]).includes(condition)) return { success: false };

  // Borrowers return their own checkouts; tool managers can return anyone's
  const checkout = await prisma.toolCheckout.findFirst({
    where:  { id: checkoutId, returnedAt: null, tool: { teamId: session.user.teamId } },
    select: { toolId: true, userId: true, tool: { select: { groupId: true } } },
  });
  if (!checkout) return { success: false };
  if (checkout.userId !== session.user.id && !canEditTools(session.user.roles)) return { success: false };

  // The returned condition becomes this tool's condition — better or worse.
  // (Other tools in the group are separate and aren't affected.)
  await prisma.$transaction([
    prisma.toolCheckout.update({
      where: { id: checkoutId },
      data:  { returnedAt: new Date(), returnCondition: condition as ToolCondition },
    }),
    prisma.tool.update({
      where: { id: checkout.toolId },
      data:  { condition: condition as ToolCondition },
    }),
  ]);

  refreshTools(`/tools/${checkout.toolId}`, `/tools/groups/${checkout.tool.groupId}`);
  return { success: true };
}

export async function retireToolAction(toolId: string): Promise<{ success: boolean }> {
  plainArgs(toolId);
  const session = await auth();
  if (!session?.user?.teamId || !canEditTools(session.user.roles)) return { success: false };
  const tool = await prisma.tool.findFirst({ where: { id: toolId, teamId: session.user.teamId }, select: { groupId: true } });
  if (!tool) return { success: false };
  await prisma.tool.update({ where: { id: toolId }, data: { retired: true } });
  await refreshArchived(prisma, tool.groupId);
  refreshTools(`/tools/${toolId}`, `/tools/groups/${tool.groupId}`);
  return { success: true };
}

/** Put a retired tool back in use */
export async function restoreToolAction(toolId: string): Promise<{ success: boolean }> {
  plainArgs(toolId);
  const session = await auth();
  if (!session?.user?.teamId || !canEditTools(session.user.roles)) return { success: false };
  const tool = await prisma.tool.findFirst({ where: { id: toolId, teamId: session.user.teamId }, select: { groupId: true } });
  if (!tool) return { success: false };
  await prisma.tool.update({ where: { id: toolId }, data: { retired: false } });
  await refreshArchived(prisma, tool.groupId);
  refreshTools(`/tools/${toolId}`, `/tools/groups/${tool.groupId}`);
  return { success: true };
}
