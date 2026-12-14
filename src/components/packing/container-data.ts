// Loading a container's page (a toolbox, tote, shelf… and its drawers or sections). Server-only.

import type { Prisma, PrismaClient } from "@/generated/prisma";
import { loadMoveTargets, loadPackLines, loadPartBoxItems, loadPickerData } from "./picker-data";
import type { AreaView, ContainerView, HomeToolView, MoveTarget, PackLineView, PartBoxItem, PickerData } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

/** What people who can't change the container get instead of the picker's data */
const EMPTY_PICKER: PickerData = { groups: [], tools: [], subcategories: [], groupLines: [] };

export interface ContainerData {
  container: ContainerView;
  /** Its drawers or sections, in order */
  areas: AreaView[];
  /** Tools that live in it or its drawers */
  tools: HomeToolView[];
  /** Lines planned for it or its drawers */
  lines: PackLineView[];
  picker: PickerData;
  moveTargets: MoveTarget[];
  partBoxItems: Record<string, PartBoxItem[]>;
}

/**
 * Everything on a container's page. A drawer or section has no page of its own: you get its
 * container and the drawer's id (show the container's page at #loc-<drawerId>). Null when it
 * isn't the team's. `forEditor` also loads the picker and the places lines can move to.
 */
export async function loadContainerDetail(db: Db, teamId: string, id: string, opts: { forEditor?: boolean } = {}): Promise<
  | null
  | { drawerOf: { id: string; travels: boolean }; drawerId: string }
  | { data: ContainerData }
> {
  const loc = await db.toolLocation.findFirst({
    where:  { id, teamId },
    select: {
      id: true, name: true, code: true, kind: true, travels: true, notes: true,
      parent:   { select: { id: true, travels: true } },
      children: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, code: true, kind: true } },
    },
  });
  if (!loc) return null;
  if (loc.parent) return { drawerOf: loc.parent, drawerId: loc.id };

  const ids = [loc.id, ...loc.children.map((c) => c.id)];
  const [tools, lines, picker, moveTargets] = await Promise.all([
    db.tool.findMany({
      where:   { teamId, retired: false, homeLocationId: { in: ids } },
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
      select:  { id: true, groupId: true, assetTag: true, condition: true, homeLocationId: true, group: { select: { name: true } } },
    }),
    loadPackLines(db, teamId, ids),
    opts.forEditor ? loadPickerData(db, teamId) : Promise.resolve(EMPTY_PICKER),
    opts.forEditor ? loadMoveTargets(db, teamId) : Promise.resolve([]),
  ]);
  const partBoxItems = await loadPartBoxItems(db, teamId, lines.flatMap((l) => (l.kind === "PART_BOX" && l.subcategoryId ? [l.subcategoryId] : [])));

  return {
    data: {
      container: { id: loc.id, name: loc.name, code: loc.code, kind: loc.kind as string, travels: loc.travels, notes: loc.notes },
      areas: loc.children.map((c) => ({ id: c.id, name: c.name, code: c.code, kind: c.kind as string })),
      tools: tools.map((t) => ({
        id: t.id, groupId: t.groupId, groupName: t.group.name, assetTag: t.assetTag, condition: t.condition as string, locationId: t.homeLocationId!,
      })),
      lines, picker, moveTargets, partBoxItems,
    },
  };
}
