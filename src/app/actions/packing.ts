"use server";

// Competition packing. Tool managers build the plan — travelling toolboxes, totes and cases, what
// lives in each drawer, and pack list lines (a tool group, an exact tool, a part box, anything
// else) in a container or loose. Team Leadership and Head Mentors start packing for an event; then
// anyone on the team helps by scanning tools (and the container each goes into), ticking lines or
// saying "All here" for a whole drawer. A checklist only: packing never changes a tool's status.

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { canEditLocations, canManagePacking, LIVE_PACK_ITEM } from "@/lib/packing";
import { locationPath } from "@/lib/locations";
import { resolveScanCode } from "@/lib/scan-code";
import { plainArgs, plainObject } from "@/lib/action-args";
import { createSignedToken } from "@/lib/signed-link";
import { CHECKLIST_LINK } from "@/lib/packing-checklist-link";

type Result = { success: true; message?: string } | { success: false; error: string };

function refresh(sessionId?: string) {
  revalidatePath("/tools", "layout");
  revalidatePath("/packing", "layout");
  if (sessionId) revalidatePath(`/packing/${sessionId}`);
}

async function member() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return { userId: session.user.id, teamId: session.user.teamId, manager: canManagePacking(session.user.roles), planner: canEditLocations(session.user.roles) };
}

/** Starts and finishes packing */
async function manager() {
  const me = await member();
  return me?.manager ? me : null;
}

/** Builds the plan: what goes in each container */
async function planner() {
  const me = await member();
  return me?.planner ? me : null;
}
const NOT_PLANNER = { success: false as const, error: "Only tool managers (Inventory Admins, Build Leads, Team Leadership and Head Mentors) can change the pack list." };

// ── The pack list ──────────────────────────────────────────────────────────────

export type PackLineKind = "TOOL_GROUP" | "TOOL" | "PART_BOX" | "OTHER";

export interface PackItemInput {
  /** What it is (worked out from the fields when left out) */
  kind?:          PackLineKind | null;
  /** TOOL_GROUP: any `quantity` tools of this group count toward the line */
  toolGroupId?:   string | null;
  /** TOOL: this exact tool */
  toolId?:        string | null;
  /** PART_BOX and OTHER: its name (Button head part box, battery cart) */
  label?:         string | null;
  quantity:       number;
  notes?:         string | null;
  /** The container, drawer or section it goes in; null: loose */
  locationId?:    string | null;
  /** PART_BOX: the inventory sub-category it usually holds */
  subcategoryId?: string | null;
}

type CleanItem = {
  kind: PackLineKind; toolGroupId: string | null; toolName: string | null; toolId: string | null; label: string | null;
  quantity: number; notes: string | null; locationId: string | null; subcategoryId: string | null;
};

/** The line as stored, or an error. A tool group line also keeps the group's name (toolName) in
 *  step until that column is dropped. */
async function cleanItem(teamId: string, input: PackItemInput): Promise<CleanItem | { error: string }> {
  const kind: PackLineKind = input.kind ?? (input.toolGroupId ? "TOOL_GROUP" : input.toolId ? "TOOL" : "OTHER");
  if (!["TOOL_GROUP", "TOOL", "PART_BOX", "OTHER"].includes(kind)) return { error: "That isn't a kind of pack list line." };
  const quantity = kind === "TOOL" ? 1 : Math.max(1, Math.min(99, Math.round(Number(input.quantity) || 1)));
  const notes    = typeof input.notes === "string" ? input.notes.trim().slice(0, 300) || null : null;
  let locationId: string | null = null;
  if (input.locationId) {
    const loc = await prisma.toolLocation.findFirst({ where: { id: input.locationId, teamId }, select: { id: true } });
    if (!loc) return { error: "That container is gone. Pick another." };
    locationId = loc.id;
  }
  const base = { kind, quantity, notes, locationId, toolGroupId: null, toolName: null, toolId: null, label: null, subcategoryId: null };
  if (kind === "TOOL_GROUP") {
    const group = input.toolGroupId ? await prisma.toolGroup.findFirst({ where: { id: input.toolGroupId, teamId }, select: { id: true, name: true } }) : null;
    if (!group) return { error: "That tool group no longer exists — pick another." };
    return { ...base, toolGroupId: group.id, toolName: group.name };
  }
  if (kind === "TOOL") {
    const tool = input.toolId ? await prisma.tool.findFirst({ where: { id: input.toolId, teamId, retired: false }, select: { id: true } }) : null;
    if (!tool) return { error: "That tool isn't in use any more — pick another." };
    return { ...base, toolId: tool.id };
  }
  const label = typeof input.label === "string" ? input.label.trim().replace(/\s+/g, " ").slice(0, 120) || null : null;
  if (!label) return { error: kind === "PART_BOX" ? "Name the part box." : "Name the item." };
  let subcategoryId: string | null = null;
  if (kind === "PART_BOX" && input.subcategoryId) {
    const sub = await prisma.inventorySubcategory.findFirst({ where: { id: input.subcategoryId, teamId }, select: { id: true } });
    if (!sub) return { error: "That inventory sub-category is gone. Pick another." };
    subcategoryId = sub.id;
  }
  return { ...base, label, subcategoryId };
}

/** Where a location is, for messages ("Red toolbox › Drawer 2", or "loose") */
async function whereName(locationId: string | null) {
  if (!locationId) return "the loose items";
  const loc = await prisma.toolLocation.findUnique({ where: { id: locationId }, select: { name: true, parent: { select: { name: true } } } });
  return loc ? locationPath(loc) : "another container";
}

/**
 * The same thing can't be planned twice: a tool group once per container (more of it there means
 * a bigger number), an exact tool once anywhere — and not when it already lives in a travelling
 * container (it's packed with it).
 */
async function conflict(teamId: string, data: CleanItem, exceptId?: string): Promise<string | null> {
  const others = { teamId, ...LIVE_PACK_ITEM, ...(exceptId ? { id: { not: exceptId } } : {}) };
  if (data.kind === "TOOL_GROUP") {
    const other = await prisma.packListItem.findFirst({
      where:  { ...others, kind: "TOOL_GROUP", toolGroupId: data.toolGroupId, locationId: data.locationId },
      select: { toolGroup: { select: { name: true } } },
    });
    return other ? `${other.toolGroup?.name ?? "That tool group"} is already planned for ${await whereName(data.locationId)} — change how many it needs instead.` : null;
  }
  if (data.kind === "TOOL") {
    const other = await prisma.packListItem.findFirst({ where: { ...others, kind: "TOOL", toolId: data.toolId }, select: { locationId: true } });
    if (other) return `That tool is already planned for ${await whereName(other.locationId)}. Move that line instead.`;
    const tool = await prisma.tool.findUnique({
      where:  { id: data.toolId! },
      select: { home: { select: { name: true, travels: true, parent: { select: { name: true, travels: true } } } } },
    });
    const home = tool?.home;
    if (home && (home.parent ? home.parent.travels : home.travels)) {
      return `That tool lives in ${locationPath(home)}, which already goes to competitions — it's packed with it.`;
    }
  }
  return null;
}

/** Add a line to the pack list (in a container, or loose) */
export async function addPackItemAction(input: PackItemInput): Promise<Result> {
  plainObject(input);
  const me = await planner();
  if (!me) return NOT_PLANNER;
  const data = await cleanItem(me.teamId, input);
  if ("error" in data) return { success: false, error: data.error };
  const clash = await conflict(me.teamId, data);
  if (clash) return { success: false, error: clash };

  const last = await prisma.packListItem.aggregate({ where: { teamId: me.teamId, locationId: data.locationId }, _max: { sortOrder: true } });
  await prisma.packListItem.create({ data: { ...data, teamId: me.teamId, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  refresh();
  return { success: true };
}

/** Change a line: what it is, how many, notes, or the container it goes in */
export async function updatePackItemAction(id: string, input: PackItemInput): Promise<Result> {
  plainObject(input);
  plainArgs(id);
  const me = await planner();
  if (!me) return NOT_PLANNER;
  const data = await cleanItem(me.teamId, input);
  if ("error" in data) return { success: false, error: data.error };
  const clash = await conflict(me.teamId, data, id);
  if (clash) return { success: false, error: clash };
  const { count } = await prisma.packListItem.updateMany({ where: { id, teamId: me.teamId, ...LIVE_PACK_ITEM }, data });
  if (!count) return { success: false, error: "Item not found." };
  refresh();
  return { success: true };
}

/** Move a line to another container, drawer or section (null: loose) */
export async function movePackItemToAction(id: string, locationId: string | null): Promise<Result> {
  plainArgs(id, locationId);
  const me = await planner();
  if (!me) return NOT_PLANNER;
  const item = await prisma.packListItem.findFirst({
    where:  { id, teamId: me.teamId, ...LIVE_PACK_ITEM },
    select: { kind: true, toolGroupId: true, toolId: true, label: true, quantity: true, notes: true, subcategoryId: true },
  });
  if (!item) return { success: false, error: "Item not found." };
  return updatePackItemAction(id, { ...item, kind: item.kind as PackLineKind, locationId });
}

/**
 * Take a line off the list. A line that was ever packed is archived instead of deleted, so
 * past packing still shows it; one that never was is simply deleted.
 */
export async function deletePackItemAction(id: string): Promise<Result> {
  plainArgs(id);
  const me = await planner();
  if (!me) return NOT_PLANNER;
  const item = await prisma.packListItem.findFirst({
    where:  { id, teamId: me.teamId, ...LIVE_PACK_ITEM },
    select: { id: true, kind: true, _count: { select: { entries: true } } },
  });
  if (!item) return { success: true };
  // Tool lines have no entries of their own (scanned tools count toward them), so they're kept
  // whenever any packing has happened since they were added
  const scanned = item.kind === "TOOL_GROUP" || item.kind === "TOOL";
  const used = item._count.entries > 0 || (scanned && await prisma.packSession.count({ where: { teamId: me.teamId } }) > 0);
  if (used) await prisma.packListItem.update({ where: { id: item.id }, data: { archivedAt: new Date() } });
  else await prisma.packListItem.delete({ where: { id: item.id } });
  refresh();
  return { success: true };
}

/** Move a line up or down among the lines in the same place */
export async function movePackItemAction(id: string, direction: "up" | "down"): Promise<Result> {
  plainArgs(id, direction);
  const me = await planner();
  if (!me) return NOT_PLANNER;
  const item = await prisma.packListItem.findFirst({ where: { id, teamId: me.teamId, ...LIVE_PACK_ITEM }, select: { locationId: true } });
  if (!item) return { success: false, error: "Item not found." };
  const items = await prisma.packListItem.findMany({
    where: { teamId: me.teamId, ...LIVE_PACK_ITEM, locationId: item.locationId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true },
  });
  const i = items.findIndex((x) => x.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= items.length) return { success: true };
  [items[i], items[j]] = [items[j], items[i]];
  await prisma.$transaction(items.map((x, n) => prisma.packListItem.update({ where: { id: x.id }, data: { sortOrder: n + 1 } })));
  refresh();
  return { success: true };
}

// ── The checklist PDF ─────────────────────────────────────────────────────────

/**
 * A short-lived link to the packing checklist PDF (blank, or a packing session's) that works
 * without a login: the iPhone home-screen app can't print a page, and the Safari window it opens
 * the PDF in isn't signed in.
 */
export async function createChecklistLinkAction(sessionId: string | null): Promise<{ success: true; path: string } | { success: false; error: string }> {
  plainArgs(sessionId);
  const me = await member();
  if (!me) return { success: false, error: "Not authenticated." };
  if (sessionId !== null) {
    if (typeof sessionId !== "string") return { success: false, error: "Packing not found." };
    const owned = await prisma.packSession.findFirst({ where: { id: sessionId, teamId: me.teamId }, select: { id: true } });
    if (!owned) return { success: false, error: "Packing not found." };
  }
  const token = createSignedToken(CHECKLIST_LINK, { userId: me.userId, teamId: me.teamId, session: sessionId });
  return { success: true, path: `/api/packing/checklist?token=${encodeURIComponent(token)}` };
}

// ── Packing sessions ─────────────────────────────────────────────────────────

export async function startPackingAction(competitionId: string): Promise<{ success: true; sessionId: string } | { success: false; error: string }> {
  plainArgs(competitionId);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can start packing." };

  const comp = await prisma.competitionEvent.findFirst({
    where:  { id: competitionId, season: { teamId: me.teamId } },
    select: { id: true, packSessions: { where: { finishedAt: null }, select: { id: true } } },
  });
  if (!comp) return { success: false, error: "Competition not found." };
  if (comp.packSessions[0]) return { success: true, sessionId: comp.packSessions[0].id }; // already packing

  const session = await prisma.packSession.create({
    data:   { teamId: me.teamId, competitionId: comp.id, startedById: me.userId },
    select: { id: true },
  });
  refresh();
  return { success: true, sessionId: session.id };
}

export async function finishPackingAction(sessionId: string, finished: boolean): Promise<Result> {
  plainArgs(sessionId, finished);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can finish packing." };
  const { count } = await prisma.packSession.updateMany({
    where: { id: sessionId, teamId: me.teamId },
    data:  { finishedAt: finished ? new Date() : null },
  });
  if (!count) return { success: false, error: "Packing not found." };
  refresh(sessionId);
  return { success: true, message: finished ? "Packing finished." : "Packing reopened." };
}

export async function deletePackSessionAction(sessionId: string): Promise<Result> {
  plainArgs(sessionId);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can delete packing." };
  await prisma.packSession.deleteMany({ where: { id: sessionId, teamId: me.teamId } });
  refresh();
  return { success: true };
}

/** A session anyone on the team can still pack into */
async function openSession(sessionId: string, teamId: string) {
  return prisma.packSession.findFirst({ where: { id: sessionId, teamId, finishedAt: null }, select: { id: true } });
}

/** A location of the team's, named in full (Red toolbox › Drawer 2) */
async function locationFor(locationId: string | null | undefined, teamId: string) {
  if (!locationId) return null;
  const loc = await prisma.toolLocation.findFirst({ where: { id: locationId, teamId }, select: { id: true, name: true, parent: { select: { name: true } } } });
  return loc ? { id: loc.id, name: locationPath(loc) } : null;
}

export type PackScanResult =
  | { success: false; error: string }
  /** name: in full (Red toolbox › Drawer 2); containerId: the toolbox a drawer is in, else itself */
  | { success: true; kind: "location"; location: { id: string; name: string; code: string; containerId: string } }
  | {
      success: true; kind: "tool";
      entryId: string;
      /** name: the tool's group (Cordless drill) */
      tool: { id: string; name: string; assetTag: string | null };
      /** Where it went (null: not said yet) */
      location: { id: string; name: string } | null;
      /** It was already packed — the scan only moved it (or did nothing) */
      already: boolean;
    };

/**
 * A scan while packing. A location barcode just answers "this is Tote 2" (the page then packs
 * into it); a tool barcode packs that tool into `locationId` (or moves it there if it was
 * already packed).
 */
export async function packScanAction(sessionId: string, code: string, locationId: string | null): Promise<PackScanResult> {
  plainArgs(sessionId, code, locationId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  if (!await openSession(sessionId, me.teamId)) return { success: false, error: "This packing list is finished." };

  const found = await resolveScanCode(me.teamId, code);
  if (found.kind === "location") {
    const loc = await prisma.toolLocation.findUnique({ where: { id: found.location.id }, select: { parentId: true, name: true, parent: { select: { name: true } } } });
    return { success: true, kind: "location", location: { ...found.location, name: loc ? locationPath(loc) : found.location.name, containerId: loc?.parentId ?? found.location.id } };
  }
  if (found.kind === "unknown") return { success: false, error: `No tool or location found with code "${code}".` };
  if (found.kind === "inventory") return { success: false, error: `${found.item.name} is inventory, not a tool — pack lists are for tools.` };

  return packTool(sessionId, me, found.tool.id, locationId);
}

/** Pack a tool picked by hand (no barcode handy) */
export async function packToolAction(sessionId: string, toolId: string, locationId: string | null): Promise<PackScanResult> {
  plainArgs(sessionId, toolId, locationId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  if (!await openSession(sessionId, me.teamId)) return { success: false, error: "This packing list is finished." };
  return packTool(sessionId, me, toolId, locationId);
}

/** Pack one tool. It counts toward its group's line (or shows under "Also packed" when its group
 *  isn't on the list). */
async function packTool(sessionId: string, me: { userId: string; teamId: string }, toolId: string, locationId: string | null): Promise<PackScanResult> {
  const [found, location] = await Promise.all([
    prisma.tool.findFirst({ where: { id: toolId, teamId: me.teamId, retired: false }, select: { id: true, assetTag: true, group: { select: { name: true } } } }),
    locationFor(locationId, me.teamId),
  ]);
  if (!found) return { success: false, error: "Tool not found." };
  const tool = { id: found.id, name: found.group.name, assetTag: found.assetTag };

  const existing = await prisma.packEntry.findUnique({
    where:  { sessionId_toolId: { sessionId, toolId: tool.id } },
    select: { id: true, location: { select: { id: true, name: true } } },
  });
  if (existing) {
    // Scanning it again with a different location moves it there
    if (location && existing.location?.id !== location.id) {
      await prisma.packEntry.update({ where: { id: existing.id }, data: { locationId: location.id } });
      refresh(sessionId);
      return { success: true, kind: "tool", entryId: existing.id, tool, location, already: true };
    }
    return { success: true, kind: "tool", entryId: existing.id, tool, location: existing.location, already: true };
  }

  const entry = await prisma.packEntry.create({
    data:   { sessionId, toolId: tool.id, locationId: location?.id ?? null, packedById: me.userId },
    select: { id: true },
  });
  refresh(sessionId);
  return { success: true, kind: "tool", entryId: entry.id, tool, location, already: false };
}

/**
 * Tick (or untick) a line packed by hand. For a tool group line, `count` says how many were
 * counted without scanning (null: all of them); scanned tools add to it.
 */
export async function tickPackItemAction(sessionId: string, itemId: string, packed: boolean, locationId: string | null, count: number | null = null): Promise<Result> {
  plainArgs(sessionId, itemId, packed, locationId, count);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  if (!await openSession(sessionId, me.teamId)) return { success: false, error: "This packing list is finished." };
  const item = await prisma.packListItem.findFirst({ where: { id: itemId, teamId: me.teamId, ...LIVE_PACK_ITEM }, select: { id: true, kind: true, quantity: true } });
  if (!item) return { success: false, error: "Item not found." };
  if (item.kind === "TOOL") return { success: false, error: "Scan that tool (or pack it from its row) instead." };
  const n = item.kind === "TOOL_GROUP" && count !== null ? Math.max(0, Math.min(item.quantity, Math.floor(Number(count) || 0))) : null;

  if (packed && n !== 0) {
    const location = await locationFor(locationId, me.teamId);
    await prisma.packEntry.upsert({
      where:  { sessionId_itemId: { sessionId, itemId } },
      create: { sessionId, itemId, locationId: location?.id ?? null, packedById: me.userId, count: n },
      update: { count: n },
    });
  } else {
    await prisma.packEntry.deleteMany({ where: { sessionId, itemId } });
  }
  refresh(sessionId);
  return { success: true };
}

/**
 * "All here": everything planned for a container (or one drawer or section) is packed — each tool
 * that lives there and each line planned for it, in one go. What was already packed stays as it was.
 */
export async function packAllHereAction(sessionId: string, locationId: string): Promise<Result & { added?: number }> {
  plainArgs(sessionId, locationId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  if (!await openSession(sessionId, me.teamId)) return { success: false, error: "This packing list is finished." };
  const loc = await prisma.toolLocation.findFirst({
    where:  { id: locationId, teamId: me.teamId },
    select: { id: true, parentId: true, children: { select: { id: true } } },
  });
  if (!loc) return { success: false, error: "That container is gone." };
  const ids = [loc.id, ...loc.children.map((c) => c.id)];
  const container = loc.parentId ?? loc.id;

  const [homed, lines] = await Promise.all([
    prisma.tool.findMany({ where: { teamId: me.teamId, retired: false, homeLocationId: { in: ids } }, select: { id: true } }),
    prisma.packListItem.findMany({ where: { teamId: me.teamId, ...LIVE_PACK_ITEM, locationId: { in: ids } }, select: { id: true, kind: true, toolId: true, tool: { select: { retired: true } } } }),
  ]);
  const toolIds = [...homed.map((t) => t.id), ...lines.filter((l) => l.kind === "TOOL" && l.toolId && !l.tool?.retired).map((l) => l.toolId!)];
  const itemIds = lines.filter((l) => l.kind !== "TOOL").map((l) => l.id);
  const res = await prisma.$transaction(async (tx) => {
    const tools = await tx.packEntry.createMany({
      data: [...new Set(toolIds)].map((toolId) => ({ sessionId, toolId, locationId: container, packedById: me.userId })),
      skipDuplicates: true,
    });
    const items = await tx.packEntry.createMany({
      data: itemIds.map((itemId) => ({ sessionId, itemId, locationId: container, packedById: me.userId })),
      skipDuplicates: true,
    });
    // Lines counted part-way are now all here
    await tx.packEntry.updateMany({ where: { sessionId, itemId: { in: itemIds }, count: { not: null } }, data: { count: null } });
    return tools.count + items.count;
  });
  refresh(sessionId);
  return { success: true, added: res, message: res ? `Packed ${res} more.` : "Everything there was already packed." };
}

/** Say (or change) where a packed tool or item went */
export async function setPackEntryLocationAction(entryId: string, locationId: string | null): Promise<Result> {
  plainArgs(entryId, locationId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  const entry = await prisma.packEntry.findFirst({
    where:  { id: entryId, session: { teamId: me.teamId, finishedAt: null } },
    select: { id: true, sessionId: true },
  });
  if (!entry) return { success: false, error: "That packed item isn't on an open packing list." };
  const location = await locationFor(locationId, me.teamId);
  if (locationId && !location) return { success: false, error: "Location not found." };

  await prisma.packEntry.update({ where: { id: entry.id }, data: { locationId: location?.id ?? null } });
  refresh(entry.sessionId);
  return { success: true };
}

/** Take something back off the packed list */
export async function unpackEntryAction(entryId: string): Promise<Result> {
  plainArgs(entryId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  const entry = await prisma.packEntry.findFirst({
    where:  { id: entryId, session: { teamId: me.teamId, finishedAt: null } },
    select: { id: true, sessionId: true },
  });
  if (!entry) return { success: false, error: "That packed item isn't on an open packing list." };
  await prisma.packEntry.delete({ where: { id: entry.id } });
  refresh(entry.sessionId);
  return { success: true };
}
