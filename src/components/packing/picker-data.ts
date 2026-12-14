// Loading what the packing components show. Server-only.

import type { Prisma, PrismaClient } from "@/generated/prisma";
import { locationPath } from "@/lib/locations";
import { packItemTitle } from "@/lib/packing";
import { loadGroupOptions } from "@/lib/tools/groups";
import { stockText } from "@/lib/inventory/units";
import type { MoveTarget, PackLineKindValue, PackLineView, PartBoxItem, PickerData } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * What the "Add to…" picker offers: the team's tool groups in use, its tools (with where each
 * lives and any line for that exact tool), its inventory sub-categories, and the tool group lines
 * already on the list.
 */
export async function loadPickerData(db: Db, teamId: string): Promise<PickerData> {
  const [options, tools, subcategories, lines] = await Promise.all([
    loadGroupOptions(db, teamId),
    db.tool.findMany({
      where:   { teamId, retired: false },
      orderBy: [{ assetTag: "asc" }, { createdAt: "asc" }],
      select:  {
        id: true, groupId: true, assetTag: true, condition: true, homeLocationId: true, homeLocation: true,
        home: { select: { name: true, travels: true, parent: { select: { name: true, travels: true } } } },
      },
    }),
    db.inventorySubcategory.findMany({ where: { teamId }, orderBy: { name: "asc" }, select: { id: true, name: true, category: true } }),
    db.packListItem.findMany({
      where:  { teamId, archivedAt: null, kind: { in: ["TOOL", "TOOL_GROUP"] } },
      select: { kind: true, toolId: true, toolGroupId: true, quantity: true, locationId: true, location: { select: { name: true, parent: { select: { name: true } } } } },
    }),
  ]);

  const plannedAt = new Map<string, string>();
  for (const l of lines) if (l.kind === "TOOL" && l.toolId) plannedAt.set(l.toolId, l.location ? locationPath(l.location) : "Loose items");

  return {
    groups: options.groups.map((g) => ({ id: g.id, name: g.name, toolType: g.toolType, subcategoryName: g.subcategoryName, units: g.units })),
    tools: tools.map((t) => ({
      id: t.id, groupId: t.groupId, assetTag: t.assetTag, condition: t.condition, homeLocationId: t.homeLocationId,
      home: t.home ? locationPath(t.home) : t.homeLocation,
      homeTravels: !!t.home && (t.home.parent ? t.home.parent.travels : t.home.travels),
      plannedAt: plannedAt.get(t.id) ?? null,
    })),
    subcategories: subcategories.map((s) => ({ id: s.id, name: s.name, category: s.category as string })),
    groupLines: lines
      .filter((l) => l.kind === "TOOL_GROUP" && l.toolGroupId)
      .map((l) => ({ toolGroupId: l.toolGroupId!, locationId: l.locationId, quantity: l.quantity })),
  };
}

/** Select this on a pack list line to pass it to packLineView() */
export const PACK_LINE_VIEW_SELECT = {
  id: true, kind: true, toolGroupId: true, toolId: true, label: true, quantity: true, notes: true, locationId: true,
  subcategoryId: true, toolName: true, sortOrder: true,
  toolGroup:   { select: { id: true, name: true, archived: true, _count: { select: { tools: { where: { retired: false } } } } } },
  tool:        { select: { id: true, assetTag: true, retired: true, group: { select: { name: true } } } },
  subcategory: { select: { id: true, name: true, category: true } },
} satisfies Prisma.PackListItemSelect;

type LineRow = Prisma.PackListItemGetPayload<{ select: typeof PACK_LINE_VIEW_SELECT }>;

/** A line as the packing components show it */
export function packLineView(l: LineRow): PackLineView {
  return {
    id: l.id, kind: l.kind as PackLineKindValue, title: packItemTitle(l),
    toolGroupId: l.toolGroupId, toolId: l.toolId, label: l.label ?? (l.kind === "TOOL_GROUP" && !l.toolGroup ? l.toolName : null),
    quantity: l.quantity, notes: l.notes, locationId: l.locationId, subcategoryId: l.subcategoryId,
    group: l.toolGroup ? { id: l.toolGroup.id, name: l.toolGroup.name, units: l.toolGroup._count.tools, archived: l.toolGroup.archived } : null,
    tool: l.tool ? { id: l.tool.id, assetTag: l.tool.assetTag, retired: l.tool.retired, groupName: l.tool.group.name } : null,
    subcategory: l.subcategory ? { id: l.subcategory.id, name: l.subcategory.name, category: l.subcategory.category as string } : null,
  };
}

/** The live pack list lines in these places (null: the loose items), in order */
export async function loadPackLines(db: Db, teamId: string, locationIds: (string | null)[]) {
  const ids = locationIds.filter((x): x is string => !!x);
  const loose = locationIds.includes(null);
  const lines = await db.packListItem.findMany({
    where:   { teamId, archivedAt: null, OR: [...(ids.length ? [{ locationId: { in: ids } }] : []), ...(loose ? [{ locationId: null }] : [])] },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select:  PACK_LINE_VIEW_SELECT,
  });
  return lines.map(packLineView);
}

/** Every place a line can move to, toolboxes then their drawers, A–Z */
export async function loadMoveTargets(db: Db, teamId: string): Promise<MoveTarget[]> {
  const tops = await db.toolLocation.findMany({
    where:   { teamId, parentId: null },
    orderBy: { name: "asc" },
    select:  { id: true, name: true, travels: true, children: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } } },
  });
  return tops.flatMap((t) => [
    { id: t.id, path: t.name, travels: t.travels, isChild: false },
    ...t.children.map((c) => ({ id: c.id, path: locationPath({ name: c.name, parent: t }), travels: t.travels, isChild: true })),
  ]);
}

/** What the part boxes' sub-categories hold in the active season (names and stock, read-only) */
export async function loadPartBoxItems(db: Db, teamId: string, subcategoryIds: string[]): Promise<Record<string, PartBoxItem[]>> {
  const ids = [...new Set(subcategoryIds)];
  if (!ids.length) return {};
  const items = await db.baseInventoryItem.findMany({
    where:   { subcategoryId: { in: ids }, archived: false, season: { teamId, isActive: true } },
    orderBy: { name: "asc" },
    take:    1000,
    select:  { id: true, name: true, currentStock: true, unitOfMeasure: true, subcategoryId: true },
  });
  const out: Record<string, PartBoxItem[]> = {};
  for (const i of items) (out[i.subcategoryId!] ??= []).push({ id: i.id, name: i.name, stock: stockText(i) });
  return out;
}
