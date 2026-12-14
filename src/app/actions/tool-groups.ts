"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import type { ToolType } from "@/generated/prisma";
import { plainArgs } from "@/lib/action-args";
import { acceptPhotoUrl, deletePhotoQuietly } from "@/lib/photos";
import { allocateToolTags } from "@/lib/tool-tags";
import { canEditTools, cleanGroupName, MAX_UNITS, TOOL_TYPE_VALUES } from "@/lib/tools/folders";
import { GROUP_COPIED_SELECT, groupNameTaken, refreshArchived, syncGroupCopies, unitCopies } from "@/lib/tools/groups";

// Tool groups: a kind of tool the team has (Cordless drill) — its name, folder (type) and
// sub-category, certification, maintenance interval, cost, photo and description. Tool editors
// change these; any member can add tools to a group.

type Result = { success: boolean; error?: string };

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const GroupSchema = z.object({
  name:                    z.string().trim().min(1, "Give the tool a name.").max(300),
  toolType:                z.enum(TOOL_TYPE_VALUES),
  subcategoryId:           text(100),
  description:             text(5000),
  requiresCertification:   z.boolean(),
  certificationName:       text(300),
  maintenanceIntervalDays: z.coerce.number().int().min(1).max(3650).nullable(),
  replacementCost:         z.coerce.number().min(0).max(1_000_000).nullable(),
  partNumber:              text(300),
  preferredVendor:         text(300),
  productUrl:              z.string().trim().max(2000).url().optional().or(z.literal("")).transform((v) => v || null),
});

async function editor() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  if (!canEditTools(session.user.roles)) return null;
  return session.user.teamId;
}
const NOT_EDITOR: Result = { success: false, error: "Only tool managers (Inventory Admins, Build Leads, Team Leadership and Head Mentors) can change this." };

function refresh(groupId?: string) {
  revalidatePath("/tools", "layout");
  if (groupId) revalidatePath(`/tools/groups/${groupId}`);
}

/** A sub-category id, if it's the team's and in that folder */
async function validSubcategory(teamId: string, toolType: string, id: string | null) {
  if (!id) return null;
  const sub = await prisma.toolSubcategory.findFirst({ where: { id, teamId, toolType: toolType as ToolType }, select: { id: true } });
  return sub?.id ?? null;
}

const field = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : undefined;
};

/**
 * Edit a group's settings. Form fields: name, toolType, subcategoryId, description,
 * requiresCertification ("on"), certificationName, maintenanceIntervalDays, replacementCost,
 * partNumber, preferredVendor, productUrl. Every tool in it follows.
 */
export async function updateToolGroupAction(
  groupId: string,
  _prev: Result | null,
  formData: FormData,
): Promise<Result> {
  plainArgs(groupId);
  const teamId = await editor();
  if (!teamId) return NOT_EDITOR;
  const parsed = GroupSchema.safeParse({
    name: field(formData, "name") ?? "", toolType: field(formData, "toolType") || "OTHER",
    subcategoryId: field(formData, "subcategoryId"), description: field(formData, "description"),
    requiresCertification: formData.get("requiresCertification") === "on",
    certificationName: field(formData, "certificationName"),
    maintenanceIntervalDays: field(formData, "maintenanceIntervalDays") || null,
    replacementCost: field(formData, "replacementCost") || null,
    partNumber: field(formData, "partNumber"), preferredVendor: field(formData, "preferredVendor"),
    productUrl: field(formData, "productUrl") ?? "",
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { success: false, error: issue?.path[0] === "productUrl" ? "The product link isn't a web address." : issue?.message ?? "Check the tool's details." };
  }
  const d = parsed.data;
  if (d.requiresCertification && !d.certificationName) return { success: false, error: "Name the certification it needs." };
  const group = await prisma.toolGroup.findFirst({ where: { id: groupId, teamId }, select: { id: true } });
  if (!group) return { success: false, error: "That tool group is gone." };
  const name = cleanGroupName(d.name);
  if (await groupNameTaken(prisma, teamId, name, groupId)) {
    return { success: false, error: `There's already a tool group called ${name}. Merge the two instead.` };
  }

  await prisma.toolGroup.update({
    where: { id: groupId },
    data: {
      name, toolType: d.toolType, subcategoryId: await validSubcategory(teamId, d.toolType, d.subcategoryId),
      description: d.description, requiresCertification: d.requiresCertification,
      certificationName: d.requiresCertification ? d.certificationName : null,
      maintenanceIntervalDays: d.maintenanceIntervalDays, replacementCost: d.replacementCost,
      partNumber: d.partNumber, preferredVendor: d.preferredVendor, productUrl: d.productUrl,
    },
  });
  await syncGroupCopies(prisma, groupId);
  revalidatePath("/packing", "layout");
  refresh(groupId);
  return { success: true };
}

/** The group's photo (shown for each of its tools that has none of its own) */
export async function updateToolGroupImageAction(groupId: string, imageUrl: string | null): Promise<Result> {
  plainArgs(groupId, imageUrl);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  const teamId = session.user.teamId;
  const image = await acceptPhotoUrl(imageUrl, teamId);
  if (imageUrl && !image) return { success: false, error: "That photo didn't upload. Try again." };
  const before = await prisma.toolGroup.findFirst({ where: { id: groupId, teamId }, select: { image: true } });
  if (!before) return { success: false, error: "That tool group is gone." };
  await prisma.toolGroup.update({ where: { id: groupId }, data: { image } });
  if (before.image && before.image !== image) await deletePhotoQuietly(before.image);
  refresh(groupId);
  return { success: true };
}

/** File a group in a folder (type) and sub-category — dragging it on the tools list */
export async function moveToolGroupAction(groupId: string, toolType: string, subcategoryId: string | null): Promise<Result> {
  plainArgs(groupId, toolType, subcategoryId);
  const teamId = await editor();
  if (!teamId) return NOT_EDITOR;
  const type = z.enum(TOOL_TYPE_VALUES).safeParse(toolType);
  if (!type.success) return { success: false, error: "That isn't a tool folder." };
  const sub = await validSubcategory(teamId, type.data, subcategoryId);
  if (subcategoryId && !sub) return { success: false, error: "That sub-category is gone." };
  const res = await prisma.toolGroup.updateMany({ where: { id: groupId, teamId }, data: { toolType: type.data, subcategoryId: sub } });
  if (!res.count) return { success: false, error: "That tool group is gone." };
  await syncGroupCopies(prisma, groupId);
  refresh(groupId);
  return { success: true };
}

/**
 * Add more of a tool ("+ Add another"): new units with the next TOOL tags, copying the newest
 * tool's manufacturer, model, space and home. Any member can.
 */
export async function addToolUnitsAction(groupId: string, count: number = 1): Promise<Result & { tags?: string[]; toolIds?: string[] }> {
  plainArgs(groupId, count);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not authenticated." };
  const teamId = session.user.teamId;
  const n = Math.min(MAX_UNITS, Math.max(1, Math.floor(Number(count) || 1)));
  const group = await prisma.toolGroup.findFirst({ where: { id: groupId, teamId }, select: { ...GROUP_COPIED_SELECT, id: true } });
  if (!group) return { success: false, error: "That tool group is gone." };
  const like = await prisma.tool.findFirst({
    where:   { groupId, retired: false },
    orderBy: { createdAt: "desc" },
    select:  { manufacturer: true, model: true, space: true, homeLocation: true, homeLocationId: true },
  });
  const tags = await allocateToolTags(prisma, teamId, n);
  const created = await prisma.$transaction(tags.map((assetTag) => prisma.tool.create({
    data:   { teamId, groupId, ...unitCopies(group), assetTag, ...(like ?? {}) },
    select: { id: true },
  })));
  await prisma.toolGroup.update({ where: { id: groupId }, data: { archived: false } });
  refresh(groupId);
  return { success: true, tags, toolIds: created.map((t) => t.id) };
}

/**
 * Merge one group into another (two names for the same tool): its tools, pack list lines and
 * ordered items move over and it's removed. The kept group keeps its settings; a photo or
 * description it lacks comes from the other.
 */
export async function mergeToolGroupsAction(fromId: string, intoId: string): Promise<Result> {
  plainArgs(fromId, intoId);
  const teamId = await editor();
  if (!teamId) return NOT_EDITOR;
  if (fromId === intoId) return { success: false, error: "Pick a different tool group to merge with." };
  const [from, into] = await Promise.all([
    prisma.toolGroup.findFirst({ where: { id: fromId, teamId }, select: { id: true, image: true, description: true, partNumber: true, preferredVendor: true, productUrl: true } }),
    prisma.toolGroup.findFirst({ where: { id: intoId, teamId }, select: { id: true, image: true, description: true, partNumber: true, preferredVendor: true, productUrl: true } }),
  ]);
  if (!from || !into) return { success: false, error: "That tool group is gone." };

  await prisma.$transaction(async (tx) => {
    await tx.tool.updateMany({ where: { groupId: from.id }, data: { groupId: into.id } });
    // Pack list lines, container by container: where both groups are planned for the same place,
    // one line needs both amounts (the other is archived, so past packing still shows it)
    const fromLines = await tx.packListItem.findMany({ where: { toolGroupId: from.id, archivedAt: null }, select: { id: true, quantity: true, locationId: true } });
    for (const fl of fromLines) {
      const same = await tx.packListItem.findFirst({ where: { toolGroupId: into.id, archivedAt: null, locationId: fl.locationId }, select: { id: true, quantity: true } });
      if (same) {
        await tx.packListItem.update({ where: { id: same.id }, data: { quantity: Math.min(99, same.quantity + fl.quantity) } });
        await tx.packListItem.update({ where: { id: fl.id }, data: { archivedAt: new Date() } });
      }
    }
    await tx.packListItem.updateMany({ where: { toolGroupId: from.id }, data: { toolGroupId: into.id } });
    await tx.purchaseLineItem.updateMany({ where: { toolGroupId: from.id }, data: { toolGroupId: into.id } });
    await tx.toolGroup.update({
      where: { id: into.id },
      data: {
        image: into.image ?? from.image, description: into.description ?? from.description,
        partNumber: into.partNumber ?? from.partNumber, preferredVendor: into.preferredVendor ?? from.preferredVendor,
        productUrl: into.productUrl ?? from.productUrl,
      },
    });
    await tx.toolGroup.delete({ where: { id: from.id } });
    await syncGroupCopies(tx, into.id);
    await refreshArchived(tx, into.id);
  });
  // The removed group's photo, if the kept one has its own
  if (from.image && into.image && from.image !== into.image) await deletePhotoQuietly(from.image);
  revalidatePath("/packing", "layout");
  revalidatePath(`/tools/groups/${from.id}`);
  refresh(into.id);
  return { success: true };
}

/** Retire every tool in a group (it moves to the archive) */
export async function retireToolGroupAction(groupId: string): Promise<Result> {
  plainArgs(groupId);
  const teamId = await editor();
  if (!teamId) return NOT_EDITOR;
  await prisma.tool.updateMany({ where: { groupId, teamId, retired: false }, data: { retired: true } });
  const g = await prisma.toolGroup.updateMany({ where: { id: groupId, teamId }, data: { archived: true } });
  if (!g.count) return { success: false, error: "That tool group is gone." };
  refresh(groupId);
  return { success: true };
}

/**
 * Bring an archived group back: the tools retired last (together, when the group was retired)
 * are back in use. Tools retired on their own before that (broken, lost) stay retired — each
 * has its own Restore.
 */
export async function restoreToolGroupAction(groupId: string): Promise<Result> {
  plainArgs(groupId);
  const teamId = await editor();
  if (!teamId) return NOT_EDITOR;
  const group = await prisma.toolGroup.findFirst({ where: { id: groupId, teamId }, select: { id: true } });
  if (!group) return { success: false, error: "That tool group is gone." };
  const last = await prisma.tool.findFirst({ where: { groupId, retired: true }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } });
  if (last) {
    // Retiring a group updates its tools in one go: anything retired within a minute of the last
    await prisma.tool.updateMany({
      where: { groupId, teamId, retired: true, updatedAt: { gte: new Date(last.updatedAt.getTime() - 60_000) } },
      data:  { retired: false },
    });
  }
  await refreshArchived(prisma, groupId);
  refresh(groupId);
  return { success: true };
}
