// Words for a tool's own settings (each unit's space and condition). Client- and server-safe.

export const SPACE_OPTS = [
  { value: "SHOP_ONLY",              label: "Shop only" },
  { value: "TRAVELS_TO_COMPETITION", label: "Travels to competition" },
  { value: "COMPETITION_ONLY",       label: "Competition only" },
];

export const CONDITION_OPTS = [
  { value: "EXCELLENT",           label: "Excellent" },
  { value: "GOOD",                label: "Good" },
  { value: "FAIR",                label: "Fair" },
  { value: "NEEDS_REPAIR",        label: "Needs repair" },
  { value: "OUT_OF_SERVICE",      label: "Out of service" },
  { value: "OUT_FOR_MAINTENANCE", label: "Out for maintenance" },
];

/** A new tool is usually in working order */
export const NEW_CONDITION_OPTS = CONDITION_OPTS.slice(0, 3);

export const spaceLabel = (v: string) => SPACE_OPTS.find((o) => o.value === v)?.label ?? v.replace(/_/g, " ").toLowerCase();
export const conditionLabel = (v: string) => CONDITION_OPTS.find((o) => o.value === v)?.label ?? v.replace(/_/g, " ").toLowerCase();

/** "Dec 18" */
export const shortDate = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** What the group's settings mean for each tool, as short read-only lines */
export function groupSettingLines(g: {
  requiresCertification: boolean; certificationName: string | null;
  maintenanceIntervalDays: number | null; replacementCost: number | null;
}, money: (n: number) => string) {
  return [
    { label: "Certification", value: g.requiresCertification ? g.certificationName ?? "Required" : "Not needed" },
    { label: "Maintenance",   value: g.maintenanceIntervalDays ? `Every ${g.maintenanceIntervalDays} days` : "Not set" },
    { label: "Replacement",   value: g.replacementCost != null ? money(g.replacementCost) : "Not set" },
  ];
}
