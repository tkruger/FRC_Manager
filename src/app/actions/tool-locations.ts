"use server";

// Locations: shelves, cabinets, toolboxes, totes and competition cases, each with a barcode
// (LOC-0001, …). A toolbox or cabinet has drawers and a tote or case can have sections — each with
// its own barcode too. Anyone can put a tool away by scanning it then a location; building and
// changing locations, and choosing which tools live in a drawer, is for the people who edit tools.

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { canEditLocations } from "@/lib/packing";
import { CHILD_KINDS, childKindFor, LOCATION_KIND_VALUES, MAX_CHILDREN, TOP_LEVEL_KINDS, TRAVEL_KINDS, locationPath, type LocationKindValue } from "@/lib/locations";
import { allocateLocationCodes, dropLinesOfHomedTools, locationNameTaken, setToolHomes, syncHomeText } from "@/lib/locations-server";
import { plainArgs, plainObject } from "@/lib/action-args";

type Result = { success: true; message?: string; id?: string } | { success: false; error: string };

function refresh() {
  revalidatePath("/tools", "layout");
  revalidatePath("/packing", "layout");
}

async function requireEditor() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return canEditLocations(session.user.roles) ? { teamId: session.user.teamId } : null;
}
const DENIED = { success: false as const, error: "Only tool managers (Inventory Admins, Build Leads, Team Leadership and Head Mentors) can change locations." };

const Name = z.string().trim().min(1, "Give it a name.").max(80, "Keep the name under 80 characters.");
const clean = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v);

export interface NewLocationInput {
  name: string;
  /** Toolbox, tote, shelf… (a drawer or section when it has a parent) */
  kind?: string | null;
  /** Make it a drawer or section of this location */
  parentId?: string | null;
  /** Goes to competitions (default: yes for toolboxes, totes, cases and carts) */
  travels?: boolean | null;
  notes?: string | null;
  /** Also make this many drawers or sections, named Drawer 1…N (Section 1…N) */
  children?: number | null;
  /** A toolbox's top tray, before Drawer 1 */
  topTray?: boolean | null;
}

/**
 * Add a location: a place of its own (toolbox, tote, shelf…), optionally with its drawers or
 * sections in one go, or a drawer/section of an existing one (parentId).
 */
export async function createLocationAction(input: NewLocationInput): Promise<Result> {
  plainObject(input);
  const me = await requireEditor();
  if (!me) return DENIED;
  const name = Name.safeParse(clean(input.name));
  if (!name.success) return { success: false, error: name.error.issues[0].message };
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 500) || null : null;

  let parent: { id: string; kind: string; parentId: string | null } | null = null;
  if (input.parentId) {
    parent = await prisma.toolLocation.findFirst({ where: { id: input.parentId, teamId: me.teamId }, select: { id: true, kind: true, parentId: true } });
    if (!parent) return { success: false, error: "That location is gone." };
    if (parent.parentId) return { success: false, error: "A drawer can't have drawers of its own." };
  }
  const kindParse = z.enum(LOCATION_KIND_VALUES).safeParse(input.kind ?? (parent ? childKindFor(parent.kind) : "OTHER"));
  if (!kindParse.success) return { success: false, error: "That isn't a kind of location." };
  let kind: LocationKindValue = kindParse.data;
  if (parent && !CHILD_KINDS.includes(kind)) kind = childKindFor(parent.kind);
  if (!parent && !TOP_LEVEL_KINDS.includes(kind)) return { success: false, error: "A drawer or section goes inside a toolbox, tote or other location." };
  if (await locationNameTaken(prisma, me.teamId, parent?.id ?? null, name.data)) {
    return { success: false, error: `There's already ${parent ? "one" : "a location"} called "${name.data}"${parent ? " in there" : ""}.` };
  }

  const childCount = parent ? 0 : Math.max(0, Math.min(MAX_CHILDREN, Math.floor(Number(input.children) || 0)));
  const tray = !parent && !!input.topTray;
  const childKind = childKindFor(kind);
  const childNames = [
    ...(tray ? ["Top tray"] : []),
    ...Array.from({ length: childCount }, (_, i) => `${childKind === "DRAWER" ? "Drawer" : "Section"} ${i + 1}`),
  ];
  const codes = await allocateLocationCodes(prisma, me.teamId, 1 + childNames.length);
  const travels = parent ? false : (input.travels ?? TRAVEL_KINDS.includes(kind));

  const created = await prisma.$transaction(async (tx) => {
    let sortOrder = 0;
    if (parent) {
      const last = await tx.toolLocation.aggregate({ where: { parentId: parent.id }, _max: { sortOrder: true } });
      sortOrder = (last._max.sortOrder ?? 0) + 1;
    }
    const loc = await tx.toolLocation.create({
      data:   { teamId: me.teamId, name: name.data, code: codes[0], kind, parentId: parent?.id ?? null, travels, notes, sortOrder },
      select: { id: true },
    });
    if (childNames.length) {
      await tx.toolLocation.createMany({
        data: childNames.map((n, i) => ({ teamId: me.teamId, name: n, code: codes[i + 1], kind: childKind, parentId: loc.id, sortOrder: i + 1 })),
      });
    }
    return loc;
  });
  refresh();
  const extra = childNames.length ? ` with ${childNames.length} ${childKind === "DRAWER" ? "drawer" : "section"}${childNames.length === 1 ? "" : "s"}` : "";
  return { success: true, id: created.id, message: `Added ${name.data} (${codes[0]})${extra}.` };
}

export interface LocationUpdate {
  name?: string;
  kind?: string;
  travels?: boolean;
  notes?: string | null;
}

/** Rename a location or change its kind, notes, or whether it travels. Tools there move with it. */
export async function updateLocationAction(id: string, input: LocationUpdate): Promise<Result> {
  plainArgs(id);
  plainObject(input);
  const me = await requireEditor();
  if (!me) return DENIED;
  const loc = await prisma.toolLocation.findFirst({ where: { id, teamId: me.teamId }, select: { id: true, name: true, kind: true, parentId: true } });
  if (!loc) return { success: false, error: "That location is gone." };

  const data: { name?: string; kind?: LocationKindValue; travels?: boolean; notes?: string | null } = {};
  if (input.name !== undefined) {
    const name = Name.safeParse(clean(input.name));
    if (!name.success) return { success: false, error: name.error.issues[0].message };
    if (name.data !== loc.name) {
      if (await locationNameTaken(prisma, me.teamId, loc.parentId, name.data, id)) return { success: false, error: `There's already one called "${name.data}" there.` };
      data.name = name.data;
    }
  }
  if (input.kind !== undefined) {
    const k = z.enum(LOCATION_KIND_VALUES).safeParse(input.kind);
    if (!k.success) return { success: false, error: "That isn't a kind of location." };
    const allowed = loc.parentId ? CHILD_KINDS : TOP_LEVEL_KINDS;
    if (!allowed.includes(k.data)) return { success: false, error: loc.parentId ? "A drawer stays a drawer or section." : "Pick a kind of place." };
    data.kind = k.data;
  }
  // Drawers go wherever their toolbox goes
  if (input.travels !== undefined && !loc.parentId) data.travels = !!input.travels;
  if (input.notes !== undefined) data.notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 500) || null : null;

  await prisma.$transaction(async (tx) => {
    await tx.toolLocation.update({ where: { id }, data });
    if (data.name) await syncHomeText(tx, me.teamId, [id]);
    // A toolbox's parts are drawers, a tote's are sections
    if (data.kind && !loc.parentId && childKindFor(data.kind) !== childKindFor(loc.kind)) {
      await tx.toolLocation.updateMany({ where: { parentId: id }, data: { kind: childKindFor(data.kind) } });
    }
    // Now going to competitions: tools living in it don't need lines of their own
    if (data.travels) {
      const homed = await tx.tool.findMany({ where: { teamId: me.teamId, home: { OR: [{ id }, { parentId: id }] } }, select: { id: true } });
      if (homed.length) await dropLinesOfHomedTools(tx, me.teamId, homed.map((t) => t.id), id);
    }
  });
  refresh();
  return { success: true, message: data.name ? `Renamed to ${data.name}.` : "Saved." };
}

/** Move a drawer or section up or down its toolbox */
export async function moveLocationAction(id: string, direction: "up" | "down"): Promise<Result> {
  plainArgs(id, direction);
  const me = await requireEditor();
  if (!me) return DENIED;
  const loc = await prisma.toolLocation.findFirst({ where: { id, teamId: me.teamId }, select: { parentId: true } });
  if (!loc?.parentId) return { success: false, error: "Only drawers and sections have an order." };
  const siblings = await prisma.toolLocation.findMany({ where: { parentId: loc.parentId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = siblings.findIndex((s) => s.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= siblings.length) return { success: true };
  [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
  await prisma.$transaction(siblings.map((s, n) => prisma.toolLocation.update({ where: { id: s.id }, data: { sortOrder: n + 1 } })));
  refresh();
  return { success: true };
}

/** What deleting a location would affect (for the confirm message) */
export async function locationUsageAction(id: string): Promise<{ drawers: number; tools: number; lines: number } | null> {
  plainArgs(id);
  const me = await requireEditor();
  if (!me) return null;
  const loc = await prisma.toolLocation.findFirst({ where: { id, teamId: me.teamId }, select: { id: true, children: { select: { id: true } } } });
  if (!loc) return null;
  const ids = [loc.id, ...loc.children.map((c) => c.id)];
  const [tools, lines] = await Promise.all([
    prisma.tool.count({ where: { homeLocationId: { in: ids }, retired: false } }),
    prisma.packListItem.count({ where: { locationId: { in: ids }, archivedAt: null } }),
  ]);
  return { drawers: loc.children.length, tools, lines };
}

/**
 * Delete a location (and its drawers or sections). Tools that lived there keep the name as plain
 * text; pack list lines planned for it become loose items; packing records lose the link.
 */
export async function deleteLocationAction(id: string): Promise<Result> {
  plainArgs(id);
  const me = await requireEditor();
  if (!me) return DENIED;
  const loc = await prisma.toolLocation.findFirst({ where: { id, teamId: me.teamId }, select: { id: true, name: true } });
  if (!loc) return { success: false, error: "That location is gone." };
  await prisma.toolLocation.delete({ where: { id } });
  refresh();
  return { success: true, message: `Deleted ${loc.name}.` };
}

/** Put a tool away at a location (makes it the tool's home). Anyone on the team can. */
export async function moveToolToLocationAction(toolId: string, locationId: string): Promise<Result> {
  plainArgs(toolId, locationId);
  const session = await auth();
  if (!session?.user?.teamId) return { success: false, error: "Not signed in." };
  const teamId = session.user.teamId;

  const [tool, loc] = await Promise.all([
    prisma.tool.findFirst({ where: { id: toolId, teamId, retired: false }, select: { id: true, assetTag: true, group: { select: { name: true } } } }),
    prisma.toolLocation.findFirst({ where: { id: locationId, teamId }, select: { id: true, name: true, parent: { select: { name: true } } } }),
  ]);
  if (!tool) return { success: false, error: "Tool not found." };
  if (!loc) return { success: false, error: "Location not found." };

  const path = locationPath(loc);
  // Only the two home fields: view-only accounts (parents) may put tools away too
  await prisma.tool.update({ where: { id: tool.id }, data: { homeLocationId: loc.id, homeLocation: path } });
  // A line of its own isn't needed once it lives in a container that goes. Only tool managers change
  // the pack list (for anyone else the line just stops counting — it's packed with the container).
  if (canEditLocations(session.user.roles)) await dropLinesOfHomedTools(prisma, teamId, [tool.id], loc.id);
  refresh();
  return { success: true, message: `${tool.group.name}${tool.assetTag ? ` ${tool.assetTag}` : ""} → ${path}` };
}

/**
 * Choose the tools that live in a drawer (or any location): they move here from wherever they
 * lived. Tool managers only.
 */
export async function setToolsHomeAction(locationId: string, toolIds: string[]): Promise<Result> {
  plainArgs(locationId, toolIds);
  const me = await requireEditor();
  if (!me) return DENIED;
  if (!Array.isArray(toolIds) || !toolIds.length) return { success: true };
  const loc = await prisma.toolLocation.findFirst({ where: { id: locationId, teamId: me.teamId }, select: { id: true } });
  if (!loc) return { success: false, error: "That location is gone." };
  const res = await setToolHomes(prisma, me.teamId, toolIds, loc.id);
  refresh();
  return { success: true, message: `${res.count} tool${res.count === 1 ? "" : "s"} moved here.` };
}

/** Take a tool out of where it lives (it has no home until it's put away somewhere) */
export async function clearToolHomeAction(toolId: string): Promise<Result> {
  plainArgs(toolId);
  const me = await requireEditor();
  if (!me) return DENIED;
  const res = await setToolHomes(prisma, me.teamId, [toolId], null);
  if (!res.count) return { success: false, error: "Tool not found." };
  refresh();
  return { success: true };
}
