// Turning a version 1 zip (FRC Manager 1.25: no tool groups or containers) into the current
// layout, the same way the updates that brought them turn a site's own data:
//   prisma/migrations/20261216120000_tool_groups   tools with the same name become one group
//   prisma/migrations/20261217120000_containers    locations get a kind, and whether they travel
// so importing an old zip gives the test site what the real site will have after those updates.

import { cleanGroupName, toolGroupKey } from "@/lib/tools/folders";
import { FORMAT, FORMAT_VERSION, type LocationRow, type PackLineRow, type ToolGroupRow, type ToolRow, type TransferData } from "./format";
import type { ToolRowV1, TransferDataV1 } from "./format-v1";

/** The value most of them have; a tie goes to the one first added */
function mostCommon<T>(units: ToolRowV1[], value: (u: ToolRowV1) => T | null, rank?: (us: ToolRowV1[]) => number): T | null {
  const by = new Map<T, ToolRowV1[]>();
  for (const u of units) {
    const v = value(u);
    if (v !== null) by.set(v, [...(by.get(v) ?? []), u]);
  }
  const first = (us: ToolRowV1[]) => us.reduce((m, u) => (u.createdAt < m ? u.createdAt : m), us[0].createdAt);
  let best: { v: T; us: ToolRowV1[] } | null = null;
  for (const [v, us] of by) {
    if (!best) { best = { v, us }; continue; }
    const r = (rank?.(us) ?? 0) - (rank?.(best.us) ?? 0);
    if (r > 0 || (r === 0 && (us.length > best.us.length || (us.length === best.us.length && first(us) < first(best.us))))) best = { v, us };
  }
  return best ? best.v : null;
}

/** Earliest added first (ties by id) */
const byAdded = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** A first guess at a location's kind from its name (the team can change it) */
function guessKind(name: string): string {
  if (/tool ?box|tool ?chest/i.test(name)) return "TOOLBOX";
  if (/tote|\bbins?\b/i.test(name)) return "TOTE";
  if (/case/i.test(name)) return "CASE";
  if (/cart/i.test(name)) return "CART";
  if (/cabinet/i.test(name)) return "CABINET";
  if (/shel(f|ves)|rack/i.test(name)) return "SHELF";
  return "OTHER";
}

export function upgradeV1(d: TransferDataV1): TransferData {
  // ── Tool groups: one per name, ignoring case and spacing ──
  const byKey = new Map<string, ToolRowV1[]>();
  for (const t of d.tools) {
    const key = toolGroupKey(t.name);
    byKey.set(key, [...(byKey.get(key) ?? []), t]);
  }
  const toolGroups: ToolGroupRow[] = [];
  const groupOfKey = new Map<string, ToolGroupRow>();
  let n = 0;
  for (const [key, all] of byKey) {
    // Settings come from the tools still in use (from all of them when every one is retired)
    const anyActive = all.some((t) => !t.retired);
    const units = anyActive ? all.filter((t) => !t.retired) : all;
    const earliest = [...units].sort(byAdded)[0];
    const intervals = units.flatMap((u) => (u.maintenanceIntervalDays === null ? [] : [u.maintenanceIntervalDays]));
    const newest = [...units].filter((u) => u.photo).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))[0];
    const g: ToolGroupRow = {
      id: `g${++n}`,
      name: cleanGroupName(earliest.name) || "Unnamed tool",
      toolType: mostCommon(units, (u) => u.toolType) ?? "OTHER",
      subcategoryId: null,
      description: null,
      photo: newest?.photo ?? null,
      requiresCertification: units.some((u) => u.requiresCertification),
      certificationName: mostCommon(
        units,
        (u) => (u.certificationName?.trim() ? u.certificationName : null),
        (us) => (us.some((u) => u.requiresCertification) ? 1 : 0),
      ),
      maintenanceIntervalDays: intervals.length ? Math.min(...intervals) : null,
      replacementCost: mostCommon(units, (u) => u.replacementCost),
      partNumber: null,
      preferredVendor: null,
      productUrl: null,
      archived: !anyActive,
    };
    toolGroups.push(g);
    groupOfKey.set(key, g);
  }

  // ── Locations: names that differ only by case get a number; a kind from the name ──
  const taken = new Set<string>();
  const renamed = new Map<string, string>();
  for (const l of [...d.locations].sort(byAdded)) {
    const base = l.name.trim() ? l.name : l.code;
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i})`;
    taken.add(name.toLowerCase());
    renamed.set(l.id, name);
  }
  const locations: LocationRow[] = d.locations.map((l) => {
    const name = renamed.get(l.id)!;
    const kind = guessKind(name);
    return {
      id: l.id, name, code: l.code, kind, parentId: null, sortOrder: 0,
      // Totes, cases and places things were packed into go to competitions
      travels: kind === "TOTE" || kind === "CASE" || l.packedInto,
      notes: null,
    };
  });
  const locByName = new Map(locations.map((l) => [l.name.toLowerCase(), l]));

  // ── Tools join their group; home is the location with that name ──
  const tools: ToolRow[] = d.tools.map((t) => {
    const g = groupOfKey.get(toolGroupKey(t.name))!;
    const home = t.homeLocation ? locByName.get(t.homeLocation.replace(/^ +| +$/g, "").toLowerCase()) : undefined;
    return {
      id: t.id, groupId: g.id, manufacturer: t.manufacturer, model: t.model, assetTag: t.assetTag, serialNumber: t.serialNumber,
      homeLocation: home ? home.name : t.homeLocation, homeLocationId: home?.id ?? null, space: t.space, condition: t.condition,
      lastMaintenanceDate: t.lastMaintenanceDate, nextMaintenanceDue: t.nextMaintenanceDue,
      // A photo that's the same as the group's is the group's
      photo: t.photo && t.photo === g.photo ? null : t.photo,
      notes: t.notes, retired: t.retired,
    };
  });

  // ── Pack list lines naming a tool point at its group; one naming a tool the team doesn't have
  // (it could never be scanned) is ticked off by hand ──
  const packLines: PackLineRow[] = d.packLines.map((l) => {
    const g = l.toolName !== null ? groupOfKey.get(toolGroupKey(l.toolName)) : undefined;
    return {
      id: l.id, kind: g ? "TOOL_GROUP" : "OTHER", locationId: null, toolId: null, toolGroupId: g?.id ?? null, subcategoryId: null,
      label: g ? l.label : (l.label ?? l.toolName), quantity: Math.max(1, l.quantity), notes: l.notes, sortOrder: l.sortOrder,
    };
  });

  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: d.exportedAt,
    team: d.team,
    season: d.season,
    toolSubcategories: [],
    toolGroups,
    locations,
    tools,
    packLines,
    inventorySubcategories: d.inventorySubcategories,
    inventoryItems: d.inventoryItems,
    photos: d.photos,
  };
}
