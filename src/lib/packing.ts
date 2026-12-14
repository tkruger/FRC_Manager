// Competition packing and tool locations — shared by pages, actions and the scan API (client-safe).
//
// What gets packed: every travelling container (a location with travels on) and what's in it —
//   · tools that live in it or one of its drawers (their home), one each, and
//   · pack list lines planned for it or its drawers/sections: "any 2 cordless drills" (TOOL_GROUP),
//     one exact tool (TOOL), a part box (PART_BOX) or anything else (OTHER);
// plus loose lines that go in no container (battery cart, bumpers). Lines in a container that
// doesn't travel aren't packed.

import type { Role } from "@/generated/prisma";
import { LOCATION_EDIT_ROLES } from "@/lib/locations";

/** Who starts and finishes packing for an event */
export const PACK_MANAGE_ROLES: Role[] = ["HEAD_MENTOR", "TEAM_LEADERSHIP"];
/** Who builds containers, decides what goes in them and keeps the pack list (same people who edit tools) */
export { LOCATION_EDIT_ROLES };
/** Who sees the audit log of tool checkouts and safety reports */
export const AUDIT_ROLES: Role[] = ["HEAD_MENTOR", "TEAM_LEADERSHIP", "SAFETY_CAPTAIN"];

export function canManagePacking(roles: string[]) {
  return roles.some((r) => (PACK_MANAGE_ROLES as string[]).includes(r));
}
export function canEditLocations(roles: string[]) {
  return roles.some((r) => (LOCATION_EDIT_ROLES as readonly string[]).includes(r));
}
export function canSeeAudit(roles: string[]) {
  return roles.some((r) => (AUDIT_ROLES as string[]).includes(r));
}

/** Barcode value for the nth location: LOC-0001 */
export function locationCode(n: number): string {
  return `LOC-${String(n).padStart(4, "0")}`;
}

/** Pack list lines still on the list (deleted lines are archived) */
export const LIVE_PACK_ITEM = { archivedAt: null } as const;

/**
 * The lines a packing session is checked against: the current list while it's open; once
 * finished, the lines that were on the list when it finished (later changes don't rewrite it).
 */
export function itemsForSession<T extends { createdAt: Date; archivedAt: Date | null }>(
  items: T[],
  session: { finishedAt: Date | null },
): T[] {
  const at = session.finishedAt;
  if (!at) return items.filter((i) => !i.archivedAt);
  return items.filter((i) => i.createdAt <= at && (!i.archivedAt || i.archivedAt > at));
}

/** What a pack list line asks for: its tool group or tool (by current name), or its own name */
export function packItemTitle(item: {
  toolGroup?: { name: string } | null; toolName?: string | null; label: string | null;
  tool?: { assetTag: string | null; group: { name: string } } | null;
}): string {
  if (item.tool) return `${item.tool.group.name}${item.tool.assetTag ? ` · ${item.tool.assetTag}` : ""}`;
  return item.toolGroup?.name ?? item.toolName ?? item.label ?? "Item";
}

export const PACK_LINE_KIND_LABELS: Record<string, string> = {
  TOOL_GROUP: "Tool group", TOOL: "Tool", PART_BOX: "Part box", OTHER: "Other item",
};

// ── Working out what's packed ───────────────────────────────────────────────────

export interface PlanLocation { id: string; parentId: string | null; travels: boolean }
export interface PlanLine {
  id: string;
  kind: string;
  toolGroupId: string | null;
  toolId: string | null;
  locationId: string | null;
  quantity: number;
  /** TOOL lines: the tool (a retired one isn't packed) — or just whether it's retired */
  tool?: { retired: boolean } | null;
  toolRetired?: boolean;
}
/** A tool and where it lives (only ones that live somewhere matter) */
export interface PlanTool { id: string; groupId: string; homeLocationId: string | null }
export interface PlanEntry {
  id: string;
  itemId: string | null;
  toolId: string | null;
  /** The packed tool's group */
  toolGroupId: string | null;
  count: number | null;
  /** Where it was packed into */
  locationId: string | null;
}

/** What a packed tool counted toward */
export type EntryUse =
  | { kind: "home"; toolId: string }
  | { kind: "line"; lineId: string }
  | { kind: "extra" };

export interface PackingResult {
  /** Per line: how many are packed (up to its quantity) and how many it needs */
  lines: Map<string, { have: number; need: number }>;
  /** Tools to pack because they live in a travelling container, and whether each is packed */
  homeTools: Map<string, { packed: boolean; locationId: string }>;
  /** What each packed tool counted toward */
  entries: Map<string, EntryUse>;
  /** Per location (drawers and their container; "loose" for loose lines): packed and needed */
  byLocation: Map<string, { have: number; need: number }>;
  packed: number;
  needed: number;
  done: boolean;
}

/** The key loose lines are counted under in byLocation */
export const LOOSE = "loose";

/**
 * What's packed against the plan. Each packed tool counts once: toward its own home first (it
 * lives in a travelling container), then a line for that exact tool, then a group line in the
 * container it was packed into, then any line for its group; else it's extra. A hand count on a
 * group line adds to its scanned tools, and "All here" (no count) fills it; other lines are
 * all-or-nothing. A line for an exact tool that's retired, or that now lives in a travelling
 * container (it's packed with that), isn't counted.
 */
export function computePacking(
  locations: PlanLocation[],
  lines: PlanLine[],
  tools: PlanTool[],
  entries: PlanEntry[],
): PackingResult {
  const byId = new Map(locations.map((l) => [l.id, l]));
  const containerOf = (id: string | null) => {
    if (!id) return null;
    const l = byId.get(id);
    return l ? (l.parentId ?? l.id) : null;
  };
  const travels = (id: string | null) => {
    const c = containerOf(id);
    return !!c && !!byId.get(c)?.travels;
  };

  // What's needed
  const homeTools = new Map<string, { packed: boolean; locationId: string }>();
  for (const t of tools) if (t.homeLocationId && travels(t.homeLocationId)) homeTools.set(t.id, { packed: false, locationId: t.homeLocationId });
  const counted = lines.filter((l) => (l.locationId === null || travels(l.locationId))
    && !(l.kind === "TOOL" && (l.tool?.retired || l.toolRetired || (l.toolId && homeTools.has(l.toolId)))));
  const lineState = new Map(counted.map((l) => [l.id, { have: 0, need: l.kind === "TOOL" ? 1 : l.quantity }]));
  const used = new Map<string, EntryUse>();

  // Each packed tool, once (before hand counts, so a scanned tool stays on its own container's line)
  const toolLine = new Map(counted.filter((l) => l.kind === "TOOL" && l.toolId).map((l) => [l.toolId!, l.id]));
  const groupLines = counted.filter((l) => l.kind === "TOOL_GROUP" && l.toolGroupId);
  const room = (id: string) => { const s = lineState.get(id)!; return s.have < s.need; };
  for (const e of entries) {
    if (!e.toolId) continue;
    const home = homeTools.get(e.toolId);
    if (home && !home.packed) { home.packed = true; used.set(e.id, { kind: "home", toolId: e.toolId }); continue; }
    const exact = toolLine.get(e.toolId);
    if (exact && room(exact)) { lineState.get(exact)!.have = 1; used.set(e.id, { kind: "line", lineId: exact }); continue; }
    const into = containerOf(e.locationId);
    const candidates = groupLines.filter((l) => l.toolGroupId === e.toolGroupId);
    const pick = (into ? candidates.find((l) => containerOf(l.locationId) === into && room(l.id)) : undefined)
      ?? candidates.find((l) => room(l.id));
    if (pick) { lineState.get(pick.id)!.have += 1; used.set(e.id, { kind: "line", lineId: pick.id }); continue; }
    used.set(e.id, { kind: "extra" });
  }

  // Then hand ticks and counts
  for (const e of entries) {
    if (!e.itemId) continue;
    const line = counted.find((l) => l.id === e.itemId);
    const st = lineState.get(e.itemId);
    if (!line || !st) continue;
    if (line.kind === "TOOL_GROUP" && e.count !== null) st.have = Math.min(st.need, st.have + e.count);
    else st.have = st.need;
  }

  // Totals, per drawer and per container
  const byLocation = new Map<string, { have: number; need: number }>();
  const add = (locationId: string | null, have: number, need: number) => {
    const keys = locationId ? [...new Set([locationId, containerOf(locationId)!])] : [LOOSE];
    for (const k of keys) {
      const cur = byLocation.get(k) ?? { have: 0, need: 0 };
      byLocation.set(k, { have: cur.have + have, need: cur.need + need });
    }
  };
  let packed = 0, needed = 0;
  for (const l of counted) {
    const s = lineState.get(l.id)!;
    add(l.locationId, s.have, s.need);
    packed += s.have; needed += s.need;
  }
  for (const h of homeTools.values()) {
    add(h.locationId, h.packed ? 1 : 0, 1);
    packed += h.packed ? 1 : 0; needed += 1;
  }
  return { lines: lineState, homeTools, entries: used, byLocation, packed, needed, done: needed > 0 && packed >= needed };
}
