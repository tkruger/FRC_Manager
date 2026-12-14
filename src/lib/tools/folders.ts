// Tool folders (the tool types), suggested sub-categories, and the rules shared by the client and
// the server. A tool group is a kind of tool the team has (Cordless drill); each physical unit is a
// Tool with its own asset tag.

export const TOOL_TYPE_OPTIONS = [
  { value: "POWER_TOOL",          label: "Power tools" },
  { value: "HAND_TOOL",           label: "Hand tools" },
  { value: "MEASUREMENT",         label: "Measurement" },
  { value: "SAFETY_EQUIPMENT",    label: "Safety equipment" },
  { value: "ELECTRICAL_TEST",     label: "Electrical test" },
  { value: "FABRICATION_MACHINE", label: "Fabrication machines" },
  { value: "PRINTER_3D",          label: "3D printers" },
  { value: "OTHER",               label: "Other" },
] as const;

export type ToolTypeValue = (typeof TOOL_TYPE_OPTIONS)[number]["value"];
export const TOOL_TYPE_VALUES = TOOL_TYPE_OPTIONS.map((t) => t.value) as [ToolTypeValue, ...ToolTypeValue[]];
/** Where a new group goes until someone sorts it (an ordered tool arriving, say) */
export const DEFAULT_TOOL_TYPE: ToolTypeValue = "OTHER";

export const toolTypeLabel = (v: string) => TOOL_TYPE_OPTIONS.find((t) => t.value === v)?.label ?? v.replace(/_/g, " ");

/** Cookie with the tool folders a person has closed (so /tools arrives with them closed) */
export const CLOSED_TOOL_FOLDERS_COOKIE = "tools-closed";

/** Sub-categories a team starts with (Tools → Sub-categories can add the missing ones back) */
export const SUGGESTED_TOOL_SUBCATEGORIES: Partial<Record<ToolTypeValue, string[]>> = {
  HAND_TOOL:        ["Hex keys", "Wrenches", "Screwdrivers", "Pliers & cutters", "Sockets & ratchets", "Files & deburring", "Clamps"],
  POWER_TOOL:       ["Drills & drivers", "Saws", "Grinders & sanders"],
  MEASUREMENT:      ["Calipers", "Squares & rulers", "Tape measures"],
  SAFETY_EQUIPMENT: ["Eye protection", "Hearing protection"],
  ELECTRICAL_TEST:  ["Multimeters", "Crimpers & strippers", "Soldering"],
};

/** The suggested sub-categories as rows ({ toolType, name }) */
export const suggestedToolSubcategories = () =>
  Object.entries(SUGGESTED_TOOL_SUBCATEGORIES).flatMap(([toolType, names]) => names!.map((name) => ({ toolType: toolType as ToolTypeValue, name })));

/** A group's name as stored: trimmed, inner runs of spaces made one */
export const cleanGroupName = (name: string) => name.trim().replace(/\s+/g, " ");
/** Two names are the same group when they match ignoring case and spacing */
export const toolGroupKey = (name: string) => cleanGroupName(name).toLowerCase();

/** Who edits tool settings, sorts groups into folders, merges them and manages sub-categories.
 *  Any member can add tools (and new groups) and check tools out. */
export const TOOL_EDIT_ROLES = ["INVENTORY_ADMIN", "BUILD_LEAD", "TEAM_LEADERSHIP", "HEAD_MENTOR"] as const;
export const canEditTools = (roles: readonly string[]) => roles.some((r) => (TOOL_EDIT_ROLES as readonly string[]).includes(r));

export const TOOL_CONDITIONS = ["EXCELLENT", "GOOD", "FAIR", "NEEDS_REPAIR", "OUT_OF_SERVICE", "OUT_FOR_MAINTENANCE"] as const;
/** Tools in these conditions can't be checked out */
export const UNAVAILABLE_CONDITIONS: readonly string[] = ["OUT_OF_SERVICE", "OUT_FOR_MAINTENANCE"];

/** Most units added at once */
export const MAX_UNITS = 50;

/** "3 tools" */
export const unitCount = (n: number) => `${n} tool${n === 1 ? "" : "s"}`;
