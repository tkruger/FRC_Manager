"use server";

// Competition packing. Team Leadership / Mentors / Head Mentors keep a master pack list
// and start packing for an event; then anyone on the team helps by scanning tools (and
// the location each one goes into) or ticking off other items. A checklist only: packing
// never changes a tool's status.

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { canManagePacking, LIVE_PACK_ITEM } from "@/lib/packing";
import { resolveScanCode } from "@/lib/scan-code";
import { plainArgs, plainObject } from "@/lib/action-args";

type Result = { success: true; message?: string } | { success: false; error: string };

function refresh(sessionId?: string) {
  revalidatePath("/tools", "layout");
  if (sessionId) revalidatePath(`/tools/pack/${sessionId}`);
}

async function member() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return { userId: session.user.id, teamId: session.user.teamId, manager: canManagePacking(session.user.roles) };
}

async function manager() {
  const me = await member();
  return me?.manager ? me : null;
}

// ── Master list ──────────────────────────────────────────────────────────────

export interface PackItemInput {
  /** A tool group: any of its tools count toward the line, by scanning — or… */
  toolGroupId?: string | null;
  /** …anything else, ticked by hand */
  label?:       string | null;
  quantity:     number;
  notes?:       string | null;
}

type CleanItem = { toolGroupId: string | null; toolName: string | null; label: string | null; quantity: number; notes: string | null };

/** The line as stored, or an error. A tool group line also keeps the group's name (toolName) in
 *  step until that column is dropped. */
async function cleanItem(teamId: string, input: PackItemInput): Promise<CleanItem | { error: string }> {
  const quantity = Math.max(1, Math.min(99, Math.round(Number(input.quantity) || 1)));
  const notes    = input.notes?.trim().slice(0, 300) || null;
  if (input.toolGroupId) {
    const group = await prisma.toolGroup.findFirst({ where: { id: input.toolGroupId, teamId }, select: { id: true, name: true } });
    if (!group) return { error: "That tool group no longer exists — pick another." };
    return { toolGroupId: group.id, toolName: group.name, label: null, quantity, notes };
  }
  const label = input.label?.trim().slice(0, 120) || null;
  if (!label) return { error: "Pick a tool group or name the item." };
  return { toolGroupId: null, toolName: null, label, quantity, notes };
}

/** A tool group goes on the list once — two lines would both count the same scanned tools */
async function duplicateGroup(teamId: string, toolGroupId: string | null, exceptId?: string): Promise<string | null> {
  if (!toolGroupId) return null;
  const other = await prisma.packListItem.findFirst({
    where:  { teamId, ...LIVE_PACK_ITEM, toolGroupId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { toolGroup: { select: { name: true } } },
  });
  return other ? `${other.toolGroup?.name ?? "That tool group"} is already on the list — change how many it needs instead.` : null;
}

export async function addPackItemAction(input: PackItemInput): Promise<Result> {
  plainObject(input);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can change the pack list." };
  const data = await cleanItem(me.teamId, input);
  if ("error" in data) return { success: false, error: data.error };
  const dup = await duplicateGroup(me.teamId, data.toolGroupId);
  if (dup) return { success: false, error: dup };

  const last = await prisma.packListItem.aggregate({ where: { teamId: me.teamId }, _max: { sortOrder: true } });
  await prisma.packListItem.create({ data: { ...data, teamId: me.teamId, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  refresh();
  return { success: true };
}

export async function updatePackItemAction(id: string, input: PackItemInput): Promise<Result> {
  plainObject(input);
  plainArgs(id);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can change the pack list." };
  const data = await cleanItem(me.teamId, input);
  if ("error" in data) return { success: false, error: data.error };
  const dup = await duplicateGroup(me.teamId, data.toolGroupId, id);
  if (dup) return { success: false, error: dup };
  const { count } = await prisma.packListItem.updateMany({ where: { id, teamId: me.teamId, ...LIVE_PACK_ITEM }, data });
  if (!count) return { success: false, error: "Item not found." };
  refresh();
  return { success: true };
}

/**
 * Take a line off the list. A line that was ever packed is archived instead of deleted, so
 * past packing still shows it; one that never was is simply deleted.
 */
export async function deletePackItemAction(id: string): Promise<Result> {
  plainArgs(id);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can change the pack list." };
  const item = await prisma.packListItem.findFirst({
    where:  { id, teamId: me.teamId, ...LIVE_PACK_ITEM },
    select: { id: true, toolGroupId: true, _count: { select: { entries: true } } },
  });
  if (!item) return { success: true };
  // A tool group line has no entries of its own (scanned tools count toward it), so it's kept
  // whenever any packing has happened since it was added
  const used = item._count.entries > 0 || (item.toolGroupId !== null && await prisma.packSession.count({ where: { teamId: me.teamId } }) > 0);
  if (used) await prisma.packListItem.update({ where: { id: item.id }, data: { archivedAt: new Date() } });
  else await prisma.packListItem.delete({ where: { id: item.id } });
  refresh();
  return { success: true };
}

/** Move an item up or down the list */
export async function movePackItemAction(id: string, direction: "up" | "down"): Promise<Result> {
  plainArgs(id, direction);
  const me = await manager();
  if (!me) return { success: false, error: "Only Team Leadership and Head Mentors can change the pack list." };
  const items = await prisma.packListItem.findMany({
    where: { teamId: me.teamId, ...LIVE_PACK_ITEM }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true },
  });
  const i = items.findIndex((x) => x.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= items.length) return { success: true };
  [items[i], items[j]] = [items[j], items[i]];
  await prisma.$transaction(items.map((x, n) => prisma.packListItem.update({ where: { id: x.id }, data: { sortOrder: n + 1 } })));
  refresh();
  return { success: true };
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

async function locationFor(locationId: string | null | undefined, teamId: string) {
  if (!locationId) return null;
  return prisma.toolLocation.findFirst({ where: { id: locationId, teamId }, select: { id: true, name: true } });
}

export type PackScanResult =
  | { success: false; error: string }
  | { success: true; kind: "location"; location: { id: string; name: string; code: string } }
  | {
      success: true; kind: "tool";
      entryId: string;
      /** name: the tool's group (Cordless drill) */
      tool: { name: string; assetTag: string | null };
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
  if (found.kind === "location") return { success: true, kind: "location", location: found.location };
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

/** Tick (or untick) a hand-packed list item */
export async function tickPackItemAction(sessionId: string, itemId: string, packed: boolean, locationId: string | null): Promise<Result> {
  plainArgs(sessionId, itemId, packed, locationId);
  const me = await member();
  if (!me) return { success: false, error: "Not signed in." };
  if (!await openSession(sessionId, me.teamId)) return { success: false, error: "This packing list is finished." };
  const item = await prisma.packListItem.findFirst({ where: { id: itemId, teamId: me.teamId, ...LIVE_PACK_ITEM }, select: { id: true } });
  if (!item) return { success: false, error: "Item not found." };

  if (packed) {
    const location = await locationFor(locationId, me.teamId);
    await prisma.packEntry.upsert({
      where:  { sessionId_itemId: { sessionId, itemId } },
      create: { sessionId, itemId, locationId: location?.id ?? null, packedById: me.userId },
      update: {},
    });
  } else {
    await prisma.packEntry.deleteMany({ where: { sessionId, itemId } });
  }
  refresh(sessionId);
  return { success: true };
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
