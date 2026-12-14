// Locations and containers, shared by the client and the server. A location is a place tools live
// or travel in. Two levels: a toolbox or cabinet has drawers, a tote, case or cart can have
// sections. Each one has its own barcode (LOC-0001). Ones that "travel" go to competitions and
// show on the Packing tab.

export const LOCATION_KIND_OPTIONS = [
  { value: "TOOLBOX", label: "Toolbox" },
  { value: "TOTE",    label: "Tote" },
  { value: "CASE",    label: "Case" },
  { value: "CART",    label: "Cart" },
  { value: "SHELF",   label: "Shelf" },
  { value: "CABINET", label: "Cabinet" },
  { value: "OTHER",   label: "Other place" },
  { value: "DRAWER",  label: "Drawer" },
  { value: "SECTION", label: "Section" },
] as const;

export type LocationKindValue = (typeof LOCATION_KIND_OPTIONS)[number]["value"];
export const LOCATION_KIND_VALUES = LOCATION_KIND_OPTIONS.map((k) => k.value) as [LocationKindValue, ...LocationKindValue[]];

/** Kinds that are places of their own (top level) */
export const TOP_LEVEL_KINDS: LocationKindValue[] = ["TOOLBOX", "TOTE", "CASE", "CART", "SHELF", "CABINET", "OTHER"];
/** Kinds that sit inside another location */
export const CHILD_KINDS: LocationKindValue[] = ["DRAWER", "SECTION"];
/** Containers built for travel: a new one of these travels unless said otherwise */
export const TRAVEL_KINDS: LocationKindValue[] = ["TOOLBOX", "TOTE", "CASE", "CART"];

export const locationKindLabel = (v: string) => LOCATION_KIND_OPTIONS.find((k) => k.value === v)?.label ?? v.replace(/_/g, " ").toLowerCase();

/** What the inner parts of a location are called: drawers in a toolbox or cabinet, else sections */
export const childKindFor = (parentKind: string): LocationKindValue =>
  parentKind === "TOOLBOX" || parentKind === "CABINET" ? "DRAWER" : "SECTION";

/** Most drawers or sections made at once */
export const MAX_CHILDREN = 30;

/** Between a container and its drawer in a full name */
export const PATH_SEP = " › ";

/** "Red toolbox › Drawer 2" (or just "Shelf A") */
export function locationPath(loc: { name: string; parent?: { name: string } | null }): string {
  return loc.parent ? `${loc.parent.name}${PATH_SEP}${loc.name}` : loc.name;
}

/** Who builds containers and decides what goes in them (the people who edit tools and locations) */
export const LOCATION_EDIT_ROLES = ["HEAD_MENTOR", "TEAM_LEADERSHIP", "BUILD_LEAD", "INVENTORY_ADMIN"] as const;
export const canEditContainers = (roles: readonly string[]) => roles.some((r) => (LOCATION_EDIT_ROLES as readonly string[]).includes(r));

/** A location's own page (pass the container: a drawer shows on its toolbox's page, at #loc-<id>).
 *  Travel containers are under Packing, shop places under Tools. */
export const locationHref = (container: { id: string; travels: boolean }, drawerId?: string) =>
  `${container.travels ? "/packing/c/" : "/tools/locations/"}${container.id}${drawerId && drawerId !== container.id ? `#loc-${drawerId}` : ""}`;
