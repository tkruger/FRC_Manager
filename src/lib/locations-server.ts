// Locations on the server: codes, names, tools' homes. Server-only.

import type { Prisma, PrismaClient } from "@/generated/prisma";
import { locationCode } from "@/lib/packing";
import { PATH_SEP, locationPath } from "@/lib/locations";

type Db = PrismaClient | Prisma.TransactionClient;

/** The next free LOC codes for the team (skips any already in use) */
export async function allocateLocationCodes(db: Db, teamId: string, count: number): Promise<string[]> {
  const codes: string[] = [];
  while (codes.length < count) {
    const need = count - codes.length;
    const { nextLocationNumber } = await db.team.update({
      where:  { id: teamId },
      data:   { nextLocationNumber: { increment: need } },
      select: { nextLocationNumber: true },
    });
    const candidates = Array.from({ length: need }, (_, i) => locationCode(nextLocationNumber - need + i));
    const taken = new Set((await db.toolLocation.findMany({ where: { teamId, code: { in: candidates } }, select: { code: true } })).map((l) => l.code));
    codes.push(...candidates.filter((c) => !taken.has(c)));
  }
  return codes;
}

/** True if a sibling (same parent, or top level) already has this name, ignoring case */
export async function locationNameTaken(db: Db, teamId: string, parentId: string | null, name: string, exceptId?: string) {
  return !!await db.toolLocation.findFirst({
    where:  { teamId, parentId, name: { equals: name.trim(), mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
}

/** "Red toolbox › Drawer 2" for a location id (null if it isn't the team's) */
export async function locationPathOf(db: Db, teamId: string, id: string) {
  const loc = await db.toolLocation.findFirst({ where: { id, teamId }, select: { id: true, name: true, parent: { select: { name: true } } } });
  return loc ? locationPath(loc) : null;
}

/** Tools' home text follows their location's full name (after a rename) — for these locations
 *  and their drawers */
export async function syncHomeText(db: Db, teamId: string, locationIds: string[]) {
  const locs = await db.toolLocation.findMany({
    where:  { teamId, OR: [{ id: { in: locationIds } }, { parentId: { in: locationIds } }] },
    select: { id: true, name: true, parent: { select: { name: true } } },
  });
  for (const l of locs) await db.tool.updateMany({ where: { teamId, homeLocationId: l.id }, data: { homeLocation: locationPath(l) } });
}

/**
 * A typed home ("Shelf A", "red toolbox › drawer 2") as a location when it names one (ignoring
 * case), else as plain text. Returns what to store on the tool.
 */
export async function resolveHomeText(db: Db, teamId: string, text: string | null | undefined): Promise<{ homeLocationId: string | null; homeLocation: string | null }> {
  const t = text?.trim().replace(/\s+/g, " ") ?? "";
  if (!t) return { homeLocationId: null, homeLocation: null };
  const parts = t.split(/\s*[›>]\s*/);
  const where: Prisma.ToolLocationWhereInput = parts.length === 2
    ? { teamId, name: { equals: parts[1], mode: "insensitive" }, parent: { name: { equals: parts[0], mode: "insensitive" } } }
    : { teamId, parentId: null, name: { equals: t, mode: "insensitive" } };
  const loc = await db.toolLocation.findFirst({ where, select: { id: true, name: true, parent: { select: { name: true } } } });
  return loc ? { homeLocationId: loc.id, homeLocation: locationPath(loc) } : { homeLocationId: null, homeLocation: t };
}

/** Make a location these tools' home */
export async function setToolHomes(db: Db, teamId: string, toolIds: string[], locationId: string | null) {
  if (!locationId) {
    return db.tool.updateMany({ where: { teamId, id: { in: toolIds } }, data: { homeLocationId: null, homeLocation: null } });
  }
  const path = await locationPathOf(db, teamId, locationId);
  if (!path) throw new Error("Location not found");
  const res = await db.tool.updateMany({ where: { teamId, id: { in: toolIds } }, data: { homeLocationId: locationId, homeLocation: path } });
  await dropLinesOfHomedTools(db, teamId, toolIds, locationId);
  return res;
}

/**
 * Tools that now live in a container that goes to competitions are packed with it, so a pack
 * list line of their own isn't needed: it's taken off the list (archived if packing has happened
 * since, so past packing still shows it).
 */
export async function dropLinesOfHomedTools(db: Db, teamId: string, toolIds: string[], locationId: string) {
  const loc = await db.toolLocation.findFirst({ where: { id: locationId, teamId }, select: { travels: true, parent: { select: { travels: true } } } });
  if (!loc || !(loc.parent ? loc.parent.travels : loc.travels)) return 0;
  const lines = await db.packListItem.findMany({ where: { teamId, kind: "TOOL", toolId: { in: toolIds }, archivedAt: null }, select: { id: true, createdAt: true } });
  if (!lines.length) return 0;
  const packedSince = await db.packSession.findFirst({ where: { teamId }, orderBy: { startedAt: "desc" }, select: { startedAt: true } });
  const keep = lines.filter((l) => packedSince && packedSince.startedAt >= l.createdAt).map((l) => l.id);
  const drop = lines.filter((l) => !keep.includes(l.id)).map((l) => l.id);
  if (keep.length) await db.packListItem.updateMany({ where: { id: { in: keep } }, data: { archivedAt: new Date() } });
  if (drop.length) await db.packListItem.deleteMany({ where: { id: { in: drop } } });
  return lines.length;
}

/** The team's locations as a tree: places A–Z, each with its drawers or sections in order */
export async function loadLocationTree(db: Db, teamId: string, opts: { travelsOnly?: boolean } = {}) {
  const tops = await db.toolLocation.findMany({
    where:   { teamId, parentId: null, ...(opts.travelsOnly ? { travels: true } : {}) },
    orderBy: [{ name: "asc" }],
    select: {
      id: true, name: true, code: true, kind: true, travels: true, notes: true, sortOrder: true,
      _count: { select: { homeTools: { where: { retired: false } }, packLines: { where: { archivedAt: null } } } },
      children: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true, name: true, code: true, kind: true, notes: true, sortOrder: true,
          _count: { select: { homeTools: { where: { retired: false } }, packLines: { where: { archivedAt: null } } } },
        },
      },
    },
  });
  return tops;
}
export type LocationTree = Awaited<ReturnType<typeof loadLocationTree>>;

export { PATH_SEP };
