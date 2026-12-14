// Loading the packing plan and progress. Server-only.

import type { Prisma, PrismaClient } from "@/generated/prisma";
import { computePacking, itemsForSession, type PlanEntry } from "@/lib/packing";

type Db = PrismaClient | Prisma.TransactionClient;

const LINE_SELECT = {
  id: true, kind: true, toolGroupId: true, toolId: true, locationId: true, quantity: true, label: true, notes: true,
  sortOrder: true, createdAt: true, archivedAt: true, toolName: true,
  toolGroup:   { select: { id: true, name: true, toolType: true } },
  tool:        { select: { id: true, assetTag: true, retired: true, homeLocationId: true, group: { select: { id: true, name: true } } } },
  subcategory: { select: { id: true, name: true, category: true } },
} satisfies Prisma.PackListItemSelect;

/**
 * Everything packing is checked against: the team's locations, the pack list lines (the live
 * list, or for a finished session the lines as they were when it finished) and the tools that
 * live somewhere (with their group).
 */
export async function loadPackingPlan(db: Db, teamId: string, session?: { finishedAt: Date | null } | null) {
  const [locations, allLines, tools] = await Promise.all([
    db.toolLocation.findMany({
      where:   { teamId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select:  { id: true, name: true, code: true, kind: true, parentId: true, travels: true, sortOrder: true, notes: true },
    }),
    db.packListItem.findMany({
      where:   { teamId, ...(session?.finishedAt ? {} : { archivedAt: null }) },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select:  LINE_SELECT,
    }),
    db.tool.findMany({
      where:  { teamId, retired: false, homeLocationId: { not: null } },
      select: { id: true, groupId: true, homeLocationId: true, assetTag: true, condition: true, group: { select: { name: true, toolType: true } } },
      orderBy: [{ assetTag: "asc" }],
    }),
  ]);
  const lines = session ? itemsForSession(allLines, session) : allLines;
  return { locations, lines, tools };
}
export type PackingPlan = Awaited<ReturnType<typeof loadPackingPlan>>;

/** A session's packed entries in the shape computePacking takes */
export function planEntries(entries: { id: string; itemId: string | null; toolId: string | null; count: number | null; locationId: string | null; tool: { groupId: string } | null }[]): PlanEntry[] {
  return entries.map((e) => ({ id: e.id, itemId: e.itemId, toolId: e.toolId, toolGroupId: e.tool?.groupId ?? null, count: e.count, locationId: e.locationId }));
}

/** Packing sessions still open, with how far along each is (for banners on Tools, Home and events) */
export async function openPackingSessions(db: Db, teamId: string) {
  const sessions = await db.packSession.findMany({
    where:   { teamId, finishedAt: null },
    orderBy: { startedAt: "asc" },
    select:  {
      id: true, competitionId: true, competition: { select: { name: true } },
      entries: { select: { id: true, itemId: true, toolId: true, count: true, locationId: true, tool: { select: { groupId: true } } } },
    },
  });
  if (!sessions.length) return [];
  const plan = await loadPackingPlan(db, teamId);
  return sessions.map((s) => {
    const r = computePacking(plan.locations, plan.lines, plan.tools, planEntries(s.entries));
    return { id: s.id, competitionId: s.competitionId, competitionName: s.competition.name, packed: r.packed, needed: r.needed, done: r.done };
  });
}
