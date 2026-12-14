// Shapes the packing components take (client-safe). Load them on the server with
// loadPickerData() (picker-data.ts) and loadContainerDetail() (container-data.ts).

/** Where the picker adds things: a container, drawer or section; null = loose items */
export interface PickerTarget {
  id: string;
  /** Full name: "Red toolbox › Drawer 2" */
  name: string;
  /** Its LocationKind (TOOLBOX, DRAWER, TOTE, …) */
  kind: string;
  /** A drawer (tools picked for it live there) */
  isDrawer: boolean;
  /** It (or the container it's in) goes to competitions */
  travels?: boolean;
}

/** A tool group in the picker (the shape loadGroupOptions() returns) */
export interface PickerGroup {
  id: string;
  name: string;
  toolType: string;
  subcategoryName: string | null;
  /** Tools in use */
  units: number;
}

/** A tool in use, and where it lives */
export interface PickerTool {
  id: string;
  groupId: string;
  assetTag: string | null;
  condition: string;
  homeLocationId: string | null;
  /** Where it lives: "Red toolbox › Drawer 2", or typed text; null = nowhere */
  home: string | null;
  /** Its home is in a container that goes to competitions (it's packed with it) */
  homeTravels: boolean;
  /** Where a line for this exact tool already puts it ("Tote 2", "Loose items"); null = none */
  plannedAt: string | null;
}

/** An inventory sub-category a part box can say it usually holds */
export interface PickerSubcategory {
  id: string;
  name: string;
  /** Its inventory category (FASTENERS, …) */
  category: string;
}

/** A tool group line already on the list (a group goes in each place once) */
export interface PickerGroupLine {
  toolGroupId: string;
  locationId: string | null;
  quantity: number;
}

/** Everything the picker needs (from loadPickerData) */
export interface PickerData {
  groups: PickerGroup[];
  tools: PickerTool[];
  subcategories: PickerSubcategory[];
  groupLines: PickerGroupLine[];
}

export type PackLineKindValue = "TOOL_GROUP" | "TOOL" | "PART_BOX" | "OTHER";

/** A pack list line, ready to show and edit */
export interface PackLineView {
  id: string;
  kind: PackLineKindValue;
  /** What it asks for: "Cordless drill", "Cordless drill · T-004", "Button head part box" */
  title: string;
  toolGroupId: string | null;
  toolId: string | null;
  label: string | null;
  quantity: number;
  notes: string | null;
  locationId: string | null;
  subcategoryId: string | null;
  /** TOOL_GROUP: the group, with how many tools it has */
  group: { id: string; name: string; units: number; archived: boolean } | null;
  /** TOOL: the exact tool */
  tool: { id: string; assetTag: string | null; retired: boolean; groupName: string } | null;
  /** PART_BOX: the inventory sub-category it usually holds */
  subcategory: { id: string; name: string; category: string } | null;
}

/** A place a line can move to */
export interface MoveTarget {
  id: string;
  /** "Red toolbox › Drawer 2" */
  path: string;
  /** Its container goes to competitions */
  travels: boolean;
  /** A drawer or section (indented in lists) */
  isChild: boolean;
}

/** An inventory item a part box usually holds (read-only: no per-fastener tracking) */
export interface PartBoxItem {
  id: string;
  name: string;
  /** "40 each" */
  stock: string;
}

/** A tool that lives in a container or one of its drawers */
export interface HomeToolView {
  id: string;
  groupId: string;
  groupName: string;
  assetTag: string | null;
  condition: string;
  locationId: string;
}

/** A drawer or section */
export interface AreaView {
  id: string;
  name: string;
  code: string;
  kind: string;
}

/** A container (or any top-level place) and everything in it */
export interface ContainerView {
  id: string;
  name: string;
  code: string;
  kind: string;
  travels: boolean;
  notes: string | null;
}
