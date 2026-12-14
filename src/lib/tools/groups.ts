// Tool groups on the server: finding and creating them, and keeping their units in step. Server-only.
//
// Release 1 of the move to groups: each unit still carries copies of its group's name, type,
// certification, maintenance interval and replacement cost (and pack list lines a copy of the
// name). Anything that changes a group calls syncGroupCopies() so older readers stay right until
// those columns are dropped.

import type { Prisma, PrismaClient, ToolType } from "@/generated/prisma";
import { cleanGroupName } from "./folders";

type Db = PrismaClient | Prisma.TransactionClient;

/** The group's settings each unit carries a copy of */
const COPIED = {
  name: true, toolType: true, requiresCertification: true, certificationName: true,
  maintenanceIntervalDays: true, replacementCost: true,
} as const;

/** What a new unit copies from its group (spread into Tool create data along with groupId) */
export function unitCopies(g: Prisma.ToolGroupGetPayload<{ select: typeof COPIED }>) {
  return {
    name: g.name, toolType: g.toolType, requiresCertification: g.requiresCertification,
    certificationName: g.certificationName, maintenanceIntervalDays: g.maintenanceIntervalDays,
    replacementCost: g.replacementCost,
  };
}

/** Select this on a group to pass it to unitCopies() */
export const GROUP_COPIED_SELECT = COPIED;

/** The team's group with this name (ignoring case and spacing), archived ones included */
export function findGroupByName(db: Db, teamId: string, name: string) {
  return db.toolGroup.findFirst({
    where:  { teamId, name: { equals: cleanGroupName(name), mode: "insensitive" } },
    select: { id: true, name: true, archived: true, toolType: true },
  });
}

export interface NewGroup {
  name: string;
  toolType?: ToolType;
  subcategoryId?: string | null;
  description?: string | null;
  image?: string | null;
  requiresCertification?: boolean;
  certificationName?: string | null;
  maintenanceIntervalDays?: number | null;
  replacementCost?: number | null;
  partNumber?: string | null;
  preferredVendor?: string | null;
  productUrl?: string | null;
}

/**
 * The group with this name, or a new one with these settings. An existing group keeps its own
 * settings, and stays archived until tools are added to it (call refreshArchived() after).
 * `created` says which happened.
 */
export async function findOrCreateGroup(db: Db, teamId: string, data: NewGroup): Promise<{ id: string; created: boolean }> {
  const name = cleanGroupName(data.name);
  const existing = await findGroupByName(db, teamId, name);
  if (existing) return { id: existing.id, created: false };
  // ON CONFLICT DO NOTHING: if someone made the same group a moment ago (unique on lower(name)),
  // nothing is inserted and nothing fails, so a surrounding transaction carries on
  const res = await db.toolGroup.createMany({ data: [{ ...data, name, teamId }], skipDuplicates: true });
  const g = await findGroupByName(db, teamId, name);
  if (!g) throw new Error(`Tool group "${name}" wasn't saved`);
  return { id: g.id, created: res.count === 1 };
}

/** True if another group of the team already has this name (ignoring case and spacing) */
export async function groupNameTaken(db: Db, teamId: string, name: string, exceptId?: string) {
  const g = await findGroupByName(db, teamId, name);
  return !!g && g.id !== exceptId;
}

/** Copy the group's settings onto its units and its name onto its pack list lines */
export async function syncGroupCopies(db: Db, groupId: string) {
  const g = await db.toolGroup.findUnique({ where: { id: groupId }, select: COPIED });
  if (!g) return;
  await db.tool.updateMany({ where: { groupId }, data: unitCopies(g) });
  await db.packListItem.updateMany({ where: { toolGroupId: groupId }, data: { toolName: g.name } });
}

/** A group is archived when it has no units in use (all retired, or none left) */
export async function refreshArchived(db: Db, groupId: string) {
  const active = await db.tool.count({ where: { groupId, retired: false } });
  await db.toolGroup.updateMany({ where: { id: groupId }, data: { archived: active === 0 } });
}

/** Include on a tool query to build a ToolRow (see tools/tool-helpers.ts) */
export const TOOL_ROW_INCLUDE = {
  group: {
    select: {
      id: true, name: true, toolType: true, image: true, requiresCertification: true, certificationName: true,
      maintenanceIntervalDays: true, replacementCost: true, subcategory: { select: { id: true, name: true } },
    },
  },
  checkouts: {
    where:  { returnedAt: null },
    select: { id: true, userId: true, expectedReturn: true, user: { select: { name: true } } },
    take:   1,
  },
  /** Where it lives, when that's one of the team's locations (for a link to it) */
  home: { select: { id: true, travels: true, parent: { select: { id: true, travels: true } } } },
} satisfies Prisma.ToolInclude;

/** The team's groups in use (for pickers: Add tool, Move to another group, pack list lines) and
 *  its sub-categories, A–Z */
export async function loadGroupOptions(db: Db, teamId: string, opts: { includeArchived?: boolean } = {}) {
  const [groups, subcategories] = await Promise.all([
    db.toolGroup.findMany({
      where:   { teamId, ...(opts.includeArchived ? {} : { archived: false }) },
      select:  { id: true, name: true, toolType: true, archived: true, subcategory: { select: { name: true } }, _count: { select: { tools: { where: { retired: false } } } } },
      orderBy: { name: "asc" },
    }),
    db.toolSubcategory.findMany({ where: { teamId }, select: { id: true, toolType: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    groups: groups.map((g) => ({ id: g.id, name: g.name, toolType: g.toolType as string, subcategoryName: g.subcategory?.name ?? null, units: g._count.tools, archived: g.archived })),
    subcategories: subcategories.map((s) => ({ id: s.id, toolType: s.toolType as string, name: s.name })),
  };
}
