// Shared by the tools list, the group page and the tool window.

import { UNAVAILABLE_CONDITIONS } from "@/lib/tools/folders";
import { locationHref } from "@/lib/locations";

/** One physical tool (a unit) with what it shows from its group */
export interface ToolRow {
  id: string;
  groupId: string;
  /** The group's name (Cordless drill) */
  name: string;
  /** The group's folder */
  toolType: string;
  subcategoryId: string | null;
  subcategoryName: string | null;
  space: string;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  assetTag: string | null;
  /** Where it lives: the location's full name (Red toolbox › Drawer 2), or typed text */
  homeLocation: string | null;
  /** The location it lives in, when it's one of the team's */
  homeLocationId: string | null;
  /** That location's page (a drawer: its toolbox's page at the drawer) */
  homeHref: string | null;
  condition: string;
  /** Certification and maintenance come from the group */
  requiresCertification: boolean;
  certificationName: string | null;
  maintenanceIntervalDays: number | null;
  replacementCost: number | null;
  notes: string | null;
  /** The photo to show: the unit's own, else the group's */
  image: string | null;
  /** True when `image` is the unit's own photo (not the group's) */
  ownImage: boolean;
  /** Open checkout, if any — each tool is one physical item */
  checkout: { id: string; userId: string; userName: string; expectedReturn: string } | null;
}

/** A tool as loaded with TOOL_ROW_INCLUDE (src/lib/tools/groups.ts) */
export interface ToolWithGroup {
  id: string;
  groupId: string;
  space: string;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  assetTag: string | null;
  homeLocation: string | null;
  homeLocationId: string | null;
  condition: string;
  notes: string | null;
  image: string | null;
  home: { id: string; travels: boolean; parent: { id: string; travels: boolean } | null } | null;
  group: {
    id: string; name: string; toolType: string; image: string | null;
    requiresCertification: boolean; certificationName: string | null;
    maintenanceIntervalDays: number | null; replacementCost: number | null;
    subcategory: { id: string; name: string } | null;
  };
  checkouts: { id: string; userId: string; expectedReturn: Date; user: { name: string } }[];
}

export function toolRow(t: ToolWithGroup): ToolRow {
  const c = t.checkouts[0];
  return {
    id: t.id, groupId: t.groupId, name: t.group.name, toolType: t.group.toolType,
    subcategoryId: t.group.subcategory?.id ?? null, subcategoryName: t.group.subcategory?.name ?? null,
    space: t.space, manufacturer: t.manufacturer, model: t.model, serialNumber: t.serialNumber,
    assetTag: t.assetTag, homeLocation: t.homeLocation, homeLocationId: t.homeLocationId, homeHref: homeHref(t.home),
    condition: t.condition,
    requiresCertification: t.group.requiresCertification, certificationName: t.group.certificationName,
    maintenanceIntervalDays: t.group.maintenanceIntervalDays, replacementCost: t.group.replacementCost,
    notes: t.notes, image: t.image ?? t.group.image, ownImage: !!t.image,
    checkout: c ? { id: c.id, userId: c.userId, userName: c.user.name, expectedReturn: c.expectedReturn.toISOString() } : null,
  };
}

/** A tool's home location page: a drawer opens on its toolbox's page, at the drawer */
export function homeHref(home: { id: string; travels: boolean; parent: { id: string; travels: boolean } | null } | null | undefined) {
  if (!home) return null;
  return locationHref(home.parent ?? home, home.id);
}

export const CONDITION_BADGE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  EXCELLENT: "success", GOOD: "success", FAIR: "warning",
  NEEDS_REPAIR: "danger", OUT_OF_SERVICE: "danger", OUT_FOR_MAINTENANCE: "warning",
};

export function isAvailable(t: Pick<ToolRow, "checkout" | "condition">) {
  return !t.checkout && !UNAVAILABLE_CONDITIONS.includes(t.condition);
}

/** A group in pickers (Add tool, Move to another group, pack list lines) */
export interface GroupOption {
  id: string;
  name: string;
  toolType: string;
  subcategoryName: string | null;
  /** Units in use */
  units: number;
  /** Every unit is retired (only listed where archived groups are asked for) */
  archived?: boolean;
}

/** A sub-category in pickers */
export interface SubcategoryOption {
  id: string;
  toolType: string;
  name: string;
}
