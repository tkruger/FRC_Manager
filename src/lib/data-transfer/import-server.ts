// Importing a data transfer zip: ADDS what the site doesn't have yet, and leaves everything it
// already has as it is — nothing is changed or deleted. Server-only.
//
// What counts as "already has":
//   tool sub-categories   same folder and name (ignoring case)
//   tool groups           same name (ignoring case and spacing)
//   locations             same name in the same place (ignoring case); else the same LOC code at
//                         the same level (a toolbox never matches a drawer)
//   tools                 same asset tag in the same tool group; untagged ones by how many of the
//                         group live in the same place
//   inventory             same stock tag and name in the active season; untagged ones by how many
//                         have the same name, part number, category, unit and amount left
// Tags and codes are numbered per team (every team has a TOOL-0001), so one that's already used
// here by something else doesn't make them the same: the new one gets the next free tag or code.
//   sub-categories        same category and name (ignoring case)
//   pack list lines       the same line (kind, place, tool or group, sub-category, name) — by count
// New things link to what they matched (a new tool in an existing group, a pack list line for an
// existing toolbox), and get new ids. Photos the new things show are uploaded first (photos route).
// The one change to existing rows: a group that gets tools in use is no longer archived.
// A version 1 zip (from FRC Manager 1.25, before tool groups) is first turned into the current
// layout the way those updates turn a site's own data (upgrade-v1.ts), then imported the same way.

import crypto from "crypto";
import { z } from "zod";
import {
  ItemCategory, ItemType, LocationKind, PackLineKind, ToolCondition, ToolSpace, ToolType, UnitOfMeasure,
  type Prisma, type PrismaClient,
} from "@/generated/prisma";
import { cleanGroupName, toolGroupKey } from "@/lib/tools/folders";
import { unitCopies } from "@/lib/tools/groups";
import { allocateLocationCodes } from "@/lib/locations-server";
import { allocateToolTags } from "@/lib/tool-tags";
import { formatStockTag } from "@/lib/inventory/stock-tags";
import { PATH_SEP } from "@/lib/locations";
import { storedPhotoId } from "@/lib/photos";
import { FORMAT, FORMAT_VERSION, type ImportCounts, type ImportPlanSummary } from "./format";
import { FORMAT_V1, type TransferDataV1 } from "./format-v1";
import { upgradeV1 } from "./upgrade-v1";

type Db = PrismaClient | Prisma.TransactionClient;

// ── What a zip may hold ─────────────────────────────────────────────────────────

// Limits are wider than anything the app's own forms take (names up to 300, notes up to 5000), so
// a real zip is never refused over one long field; they only stop absurd ones.
const LIST = 20_000;
const SHORT = 1000;
const LONG = 20_000;
const id = z.string().min(1).max(64);
const text = (max: number) => z.string().max(max).nullable();
const short = text(SHORT);
const long = text(LONG);
const name = z.string().trim().min(1).max(SHORT);
const num = z.number().finite().nullable();
/** What the database's whole-number columns hold */
const int = z.number().int().min(-2_147_483_648).max(2_147_483_647);
const code = z.string().max(100);
const photoKey = z.string().regex(/^[a-z0-9]{1,64}$/i).nullable();
const when = z.string().max(40).nullable();

const TransferSchema = z.object({
  format:  z.literal(FORMAT),
  version: z.literal(FORMAT_VERSION),
  exportedAt: z.string().max(40),
  team:   z.object({ number: z.number().int(), name: z.string().max(SHORT) }),
  season: z.object({ name: z.string().max(SHORT), year: z.number().int() }).nullable(),
  toolSubcategories: z.array(z.object({ id, toolType: z.enum(ToolType), name })).max(LIST),
  toolGroups: z.array(z.object({
    id, name, toolType: z.enum(ToolType), subcategoryId: id.nullable(), description: long, photo: photoKey,
    requiresCertification: z.boolean(), certificationName: short, maintenanceIntervalDays: int.nullable(), replacementCost: num,
    partNumber: short, preferredVendor: short, productUrl: long, archived: z.boolean(),
  })).max(LIST),
  locations: z.array(z.object({
    id, name, code: code.trim().min(1), kind: z.enum(LocationKind), parentId: id.nullable(), sortOrder: int,
    travels: z.boolean(), notes: long,
  })).max(LIST),
  tools: z.array(z.object({
    id, groupId: id, manufacturer: short, model: short, assetTag: short, serialNumber: short,
    homeLocation: short, homeLocationId: id.nullable(), space: z.enum(ToolSpace), condition: z.enum(ToolCondition),
    lastMaintenanceDate: when, nextMaintenanceDue: when, photo: photoKey, notes: long, retired: z.boolean(),
  })).max(LIST),
  packLines: z.array(z.object({
    id, kind: z.enum(PackLineKind), locationId: id.nullable(), toolId: id.nullable(), toolGroupId: id.nullable(),
    subcategoryId: id.nullable(), label: short, quantity: z.number().int().min(1).max(10_000), notes: long, sortOrder: int,
  })).max(LIST),
  inventorySubcategories: z.array(z.object({ id, category: z.enum(ItemCategory), name })).max(LIST),
  inventoryItems: z.array(z.object({
    // The app doesn't trim item names, so a blank one gets a stand-in rather than refusing the zip
    id, name: z.string().max(SHORT).transform((s) => s.trim() || "Unnamed item"),
    partNumber: short, category: z.enum(ItemCategory), subcategoryId: id.nullable(), itemType: z.enum(ItemType),
    description: long, unitOfMeasure: z.enum(UnitOfMeasure), currentStock: z.number().finite(), minStockThreshold: z.number().finite(),
    reorderQuantity: z.number().finite(), preferredSupplier: short, alternateSupplier: short, supplierLeadDays: int.nullable(),
    unitCost: num, isKopItem: z.boolean(), kopSeason: int.nullable(), isFirstChoiceItem: z.boolean(), firstChoiceCreditCost: num,
    fairMarketValue: num, storageLocation: short, photo: photoKey, notes: long, amountLeft: short, stockTag: short,
    archived: z.boolean(), retiredAt: when,
  })).max(LIST),
  photos: z.array(z.object({
    key: z.string().regex(/^[a-z0-9]{1,64}$/i), file: z.string().max(200), thumb: z.string().max(200).nullable(), contentType: z.string().max(50),
  })).max(LIST),
});
export type ImportData = z.infer<typeof TransferSchema>;

/** Version 1 (FRC Manager 1.25, before tool groups and containers; format-v1.ts) */
const TransferSchemaV1 = z.object({
  format:  z.literal(FORMAT),
  version: z.literal(FORMAT_V1),
  exportedAt: z.string().max(40),
  team:   z.object({ number: z.number().int(), name: z.string().max(SHORT) }),
  season: z.object({ name: z.string().max(SHORT), year: z.number().int() }).nullable(),
  locations: z.array(z.object({
    id, name: z.string().max(SHORT), code, packedInto: z.boolean(), createdAt: z.string().max(40),
  })).max(LIST),
  tools: z.array(z.object({
    id, name: z.string().max(SHORT), toolType: z.enum(ToolType), manufacturer: short, model: short, assetTag: short,
    serialNumber: short, homeLocation: short, space: z.enum(ToolSpace), condition: z.enum(ToolCondition),
    requiresCertification: z.boolean(), certificationName: short, maintenanceIntervalDays: int.nullable(), replacementCost: num,
    lastMaintenanceDate: when, nextMaintenanceDue: when, photo: photoKey, notes: long, retired: z.boolean(),
    createdAt: z.string().max(40), updatedAt: z.string().max(40),
  })).max(LIST),
  packLines: z.array(z.object({
    id, toolName: short, label: short, quantity: z.number().int().min(0).max(10_000), notes: long, sortOrder: int,
    createdAt: z.string().max(40),
  })).max(LIST),
  inventorySubcategories: TransferSchema.shape.inventorySubcategories,
  inventoryItems: TransferSchema.shape.inventoryItems,
  photos: TransferSchema.shape.photos,
});

const damaged = (e: z.ZodError) => {
  const issue = e.issues[0];
  return `This isn't an FRC Manager data zip, or it's damaged (${issue ? `${issue.path.join(".")}: ${issue.message}` : "unreadable"}).`;
};

/**
 * The zip's data.json, checked; or why it can't be imported. A version 1 zip (from a site that
 * doesn't have tool groups yet) is turned into the current layout first.
 */
export function parseTransfer(raw: unknown): { ok: true; data: ImportData } | { ok: false; error: string } {
  let input = raw;
  if (raw && typeof raw === "object" && (raw as { format?: unknown }).format === FORMAT) {
    const version = (raw as { version?: unknown }).version;
    if (version === FORMAT_V1) {
      const v1 = TransferSchemaV1.safeParse(raw);
      if (!v1.success) {
        // An early test-site build also called its zips version 1
        if ("toolGroups" in raw) return { ok: false, error: "This zip came from an older test-site build. Export it again." };
        return { ok: false, error: damaged(v1.error) };
      }
      input = upgradeV1(v1.data as TransferDataV1);
    } else if (typeof version === "number" && version > FORMAT_VERSION) {
      return { ok: false, error: "This zip was made by a newer version of FRC Manager than this site. Update this site first." };
    }
  }
  const r = TransferSchema.safeParse(input);
  if (!r.success) return { ok: false, error: damaged(r.error) };
  return { ok: true, data: r.data };
}

// ── Working out what to add ─────────────────────────────────────────────────────

/** A new id in the same shape as the ones the app makes */
const newId = () => `c${crypto.randomBytes(12).toString("hex")}`;
const lower = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const dateOrNull = (s: string | null) => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
/** A shop link only if it's a web address (what the app's own form accepts) */
const webUrl = (s: string | null) => {
  try { return s && /^https?:$/.test(new URL(s).protocol) ? s : null; } catch { return null; }
};
const zeroCounts = (): ImportCounts => ({ toolSubcategories: 0, toolGroups: 0, locations: 0, tools: 0, packLines: 0, inventorySubcategories: 0, inventoryItems: 0 });

/** Things matched by count: the site's own ones with the same key are used up one each, the rest are new */
class Buckets {
  private m = new Map<string, string[]>();
  add(key: string, id: string) { this.m.set(key, [...(this.m.get(key) ?? []), id]); }
  /** One of the site's things with this key (not used before), or null */
  take(key: string): string | null { const l = this.m.get(key); return l?.length ? l.shift()! : null; }
}

type GroupCopies = Parameters<typeof unitCopies>[0];

export interface ImportPlan {
  summary: ImportPlanSummary;
  seasonId: string | null;
  toolSubcategories: Prisma.ToolSubcategoryCreateManyInput[];
  inventorySubcategories: Prisma.InventorySubcategoryCreateManyInput[];
  toolGroups: (Prisma.ToolGroupCreateManyInput & { id: string; photo: string | null })[];
  /** Top-level first, so each drawer's toolbox is there before it; code null: give it a new one */
  locations: (Omit<Prisma.ToolLocationCreateManyInput, "code"> & { id: string; code: string | null })[];
  /** retag: its tag was another tool's here, so it gets the next free one */
  tools: (Prisma.ToolCreateManyInput & { photo: string | null; retag: boolean })[];
  inventoryItems: (Prisma.BaseInventoryItemCreateManyInput & { photo: string | null; retag: boolean })[];
  packLines: Prisma.PackListItemCreateManyInput[];
  /** Groups getting tools, to set whether they're archived */
  groupsWithNewTools: string[];
}

/** What importing this data would add to the team (and what it would leave alone) */
export async function buildPlan(db: Db, teamId: string, data: ImportData): Promise<ImportPlan> {
  const add = zeroCounts();
  const skip = zeroCounts();
  const notes: string[] = [];

  const season = await db.season.findFirst({ where: { teamId, isActive: true }, select: { id: true } });
  const [tSubs, tGroups, tLocs, tTools, iSubs, tItems, tLines] = await Promise.all([
    db.toolSubcategory.findMany({ where: { teamId }, select: { id: true, toolType: true, name: true } }),
    db.toolGroup.findMany({
      where:  { teamId },
      select: { id: true, name: true, toolType: true, requiresCertification: true, certificationName: true, maintenanceIntervalDays: true, replacementCost: true },
    }),
    db.toolLocation.findMany({ where: { teamId }, select: { id: true, name: true, code: true, parentId: true } }),
    db.tool.findMany({ where: { teamId }, select: { id: true, assetTag: true, groupId: true, homeLocationId: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    db.inventorySubcategory.findMany({ where: { teamId }, select: { id: true, category: true, name: true } }),
    season
      ? db.baseInventoryItem.findMany({
          where:   { seasonId: season.id },
          select:  { id: true, stockTag: true, name: true, partNumber: true, category: true, unitOfMeasure: true, amountLeft: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([]),
    db.packListItem.findMany({
      where:  { teamId, archivedAt: null },
      select: { id: true, kind: true, locationId: true, toolId: true, toolGroupId: true, subcategoryId: true, label: true, sortOrder: true },
    }),
  ]);

  // Tool sub-categories
  const tSubByKey = new Map(tSubs.map((s) => [`${s.toolType}|${lower(s.name)}`, s.id]));
  const tSubMap = new Map<string, string>();
  const toolSubcategories: ImportPlan["toolSubcategories"] = [];
  for (const s of data.toolSubcategories) {
    const key = `${s.toolType}|${lower(s.name)}`;
    const have = tSubByKey.get(key);
    if (have) { tSubMap.set(s.id, have); skip.toolSubcategories++; continue; }
    const nid = newId();
    toolSubcategories.push({ id: nid, teamId, toolType: s.toolType, name: s.name.trim() });
    tSubByKey.set(key, nid);
    tSubMap.set(s.id, nid);
    add.toolSubcategories++;
  }

  // Inventory sub-categories (the team's, whatever the season — pack list part boxes use them too)
  const iSubByKey = new Map(iSubs.map((s) => [`${s.category}|${lower(s.name)}`, s.id]));
  const iSubMap = new Map<string, string>();
  const inventorySubcategories: ImportPlan["inventorySubcategories"] = [];
  for (const s of data.inventorySubcategories) {
    const key = `${s.category}|${lower(s.name)}`;
    const have = iSubByKey.get(key);
    if (have) { iSubMap.set(s.id, have); skip.inventorySubcategories++; continue; }
    const nid = newId();
    inventorySubcategories.push({ id: nid, teamId, category: s.category, name: s.name.trim() });
    iSubByKey.set(key, nid);
    iSubMap.set(s.id, nid);
    add.inventorySubcategories++;
  }

  // Tool groups
  const groupByKey = new Map(tGroups.map((g) => [toolGroupKey(g.name), g.id]));
  const groupCopies = new Map<string, GroupCopies>(tGroups.map((g) => [g.id, g]));
  const groupMap = new Map<string, string>();
  const toolGroups: ImportPlan["toolGroups"] = [];
  for (const g of data.toolGroups) {
    const key = toolGroupKey(g.name);
    const have = groupByKey.get(key);
    if (have) { groupMap.set(g.id, have); skip.toolGroups++; continue; }
    const nid = newId();
    const row = {
      id: nid, teamId, name: cleanGroupName(g.name), toolType: g.toolType,
      subcategoryId: g.subcategoryId ? tSubMap.get(g.subcategoryId) ?? null : null,
      description: g.description, requiresCertification: g.requiresCertification, certificationName: g.certificationName,
      maintenanceIntervalDays: g.maintenanceIntervalDays, replacementCost: g.replacementCost, partNumber: g.partNumber,
      preferredVendor: g.preferredVendor, productUrl: webUrl(g.productUrl), archived: g.archived, photo: g.photo,
    };
    toolGroups.push(row);
    groupByKey.set(key, nid);
    groupCopies.set(nid, row);
    groupMap.set(g.id, nid);
    add.toolGroups++;
  }

  // Locations: toolboxes, shelves and totes first, then their drawers and sections
  const locInfo = new Map(tLocs.map((l) => [l.id, { name: l.name, parentId: l.parentId }]));
  const locByCode = new Map(tLocs.map((l) => [lower(l.code), l.id]));
  const locByName = new Map(tLocs.map((l) => [`${l.parentId ?? ""}|${lower(l.name)}`, l.id]));
  const usedCodes = new Set(tLocs.map((l) => lower(l.code)));
  const locMap = new Map<string, string>();
  const locations: ImportPlan["locations"] = [];
  const srcIds = new Set(data.locations.map((l) => l.id));
  const ordered = [
    ...data.locations.filter((l) => !l.parentId || !srcIds.has(l.parentId)),
    ...data.locations.filter((l) => l.parentId && srcIds.has(l.parentId)),
  ];
  for (const l of ordered) {
    // Two levels only: a drawer's toolbox is in the first part (a deeper one goes top level)
    const parent = l.parentId ? locMap.get(l.parentId) ?? null : null;
    const nameKey = `${parent ?? ""}|${lower(l.name)}`;
    const byCode = locByCode.get(lower(l.code));
    const sameLevel = byCode && (locInfo.get(byCode)?.parentId ?? null) === parent;
    const have = locByName.get(nameKey) ?? (sameLevel ? byCode : undefined);
    if (have) { locMap.set(l.id, have); skip.locations++; continue; }
    const nid = newId();
    const code = usedCodes.has(lower(l.code)) ? null : l.code.trim();
    if (code) { usedCodes.add(lower(code)); locByCode.set(lower(code), nid); }
    locations.push({ id: nid, teamId, name: l.name.trim(), code, kind: l.kind, parentId: parent, sortOrder: l.sortOrder, travels: l.travels, notes: l.notes });
    locByName.set(nameKey, nid);
    locInfo.set(nid, { name: l.name.trim(), parentId: parent });
    locMap.set(l.id, nid);
    add.locations++;
  }
  const pathOf = (locId: string) => {
    const l = locInfo.get(locId);
    if (!l) return null;
    const p = l.parentId ? locInfo.get(l.parentId) : null;
    return p ? `${p.name}${PATH_SEP}${l.name}` : l.name;
  };

  // Tools. Untagged ones (and ones whose tag is something else's here) are matched by count among
  // this site's tools that no tag in the zip claims
  const srcToolTags = new Set(data.tools.flatMap((t) => (t.assetTag?.trim() ? [lower(t.assetTag)] : [])));
  const toolByTag = new Map<string, { id: string; groupId: string }>();
  const untagged = new Buckets();
  /** How a pack list line names its tool: by tag, or by group and place (untagged) */
  const toolDesc = new Map<string, string>();
  for (const t of tTools) {
    const tg = lower(t.assetTag);
    if (tg) toolByTag.set(tg, { id: t.id, groupId: t.groupId });
    if (!tg || !srcToolTags.has(tg)) untagged.add(`${t.groupId}|${t.homeLocationId ?? ""}`, t.id);
    toolDesc.set(t.id, tg ? `tag:${tg}` : `at:${t.groupId}|${t.homeLocationId ?? ""}`);
  }
  const toolMap = new Map<string, string>();
  const tools: ImportPlan["tools"] = [];
  const groupsWithNewTools = new Set<string>();
  let orphanTools = 0;
  for (const t of data.tools) {
    const groupId = groupMap.get(t.groupId);
    const copies = groupId ? groupCopies.get(groupId) : undefined;
    if (!groupId || !copies) { orphanTools++; continue; }
    const home = t.homeLocationId ? locMap.get(t.homeLocationId) ?? null : null;
    const bucket = `${groupId}|${home ?? ""}`;
    let tag = t.assetTag?.trim() || null;
    let retag = false;
    let have: string | null = null;
    if (tag) {
      const same = toolByTag.get(lower(tag));
      if (same?.groupId === groupId) have = same.id;
      // Its tag is a different tool's here: it gets the next free tag (unless an earlier import added it)
      else if (same) { tag = null; retag = true; have = untagged.take(bucket); }
    } else {
      have = untagged.take(bucket);
    }
    if (have) { toolMap.set(t.id, have); skip.tools++; continue; }
    const nid = newId();
    tools.push({
      id: nid, teamId, groupId, ...unitCopies(copies), retag,
      manufacturer: t.manufacturer, model: t.model, assetTag: tag, serialNumber: t.serialNumber,
      homeLocationId: home, homeLocation: home ? pathOf(home) : t.homeLocation,
      space: t.space, condition: t.condition,
      lastMaintenanceDate: dateOrNull(t.lastMaintenanceDate), nextMaintenanceDue: dateOrNull(t.nextMaintenanceDue),
      notes: t.notes, retired: t.retired, photo: t.photo,
    });
    if (tag) toolByTag.set(lower(tag), { id: nid, groupId });
    toolDesc.set(nid, tag ? `tag:${lower(tag)}` : `at:${bucket}`);
    toolMap.set(t.id, nid);
    groupsWithNewTools.add(groupId);
    add.tools++;
  }
  if (orphanTools) notes.push(`${orphanTools} tool${orphanTools === 1 ? "" : "s"} in the zip had no tool group and ${orphanTools === 1 ? "was" : "were"} left out.`);

  // Inventory (into this site's active season)
  const inventoryItems: ImportPlan["inventoryItems"] = [];
  if (!season) {
    if (data.inventoryItems.length) notes.push(`This site has no active season, so the ${data.inventoryItems.length} inventory items were left out. Start a season and import again to add them.`);
  } else {
    const srcStockTags = new Set(data.inventoryItems.flatMap((i) => (i.stockTag?.trim() ? [lower(i.stockTag)] : [])));
    const itemByTag = new Map<string, { id: string; name: string }>();
    const untaggedItems = new Buckets();
    const itemKey = (i: { name: string; partNumber: string | null; category: string; unitOfMeasure: string; amountLeft: string | null }) =>
      [lower(i.name), lower(i.partNumber), i.category, i.unitOfMeasure, lower(i.amountLeft)].join("|");
    for (const i of tItems) {
      const tg = lower(i.stockTag);
      if (tg) itemByTag.set(tg, { id: i.id, name: lower(i.name) });
      if (!tg || !srcStockTags.has(tg)) untaggedItems.add(itemKey(i), i.id);
    }
    for (const i of data.inventoryItems) {
      let tag = i.stockTag?.trim() || null;
      let retag = false;
      let have: string | null = null;
      if (tag) {
        const same = itemByTag.get(lower(tag));
        if (same?.name === lower(i.name)) have = same.id;
        // Its tag is a different item's here: it gets the next free one (unless an earlier import added it)
        else if (same) { tag = null; retag = true; have = untaggedItems.take(itemKey(i)); }
      } else {
        have = untaggedItems.take(itemKey(i));
      }
      if (have) { skip.inventoryItems++; continue; }
      const nid = newId();
      const { subcategoryId, retiredAt, photo, ...fields } = i;
      inventoryItems.push({
        ...fields, id: nid, seasonId: season.id, name: i.name.trim(), stockTag: tag, retag,
        subcategoryId: subcategoryId ? iSubMap.get(subcategoryId) ?? null : null,
        retiredAt: dateOrNull(retiredAt), photo,
      });
      if (tag) itemByTag.set(lower(tag), { id: nid, name: lower(i.name) });
      add.inventoryItems++;
    }
  }

  // Pack list lines (what goes in each toolbox and tote, and loose)
  const lineKey = (l: { kind: string; locationId: string | null; toolId: string | null; toolGroupId: string | null; subcategoryId: string | null; label: string | null }) =>
    [l.kind, l.locationId ?? "", l.toolGroupId ?? "", l.toolId ? toolDesc.get(l.toolId) ?? l.toolId : "", l.subcategoryId ?? "", lower(l.label)].join("|");
  const lineBuckets = new Buckets();
  for (const l of tLines) lineBuckets.add(lineKey(l), l.id);
  const nextSort = Math.max(-1, ...tLines.map((l) => l.sortOrder)) + 1;
  const groupNames = new Map([...groupCopies].map(([gid, g]) => [gid, g.name]));
  const packLines: ImportPlan["packLines"] = [];
  let lostLines = 0;
  for (const l of data.packLines) {
    const mapped = {
      kind: l.kind,
      locationId:    l.locationId ? locMap.get(l.locationId) ?? null : null,
      toolId:        l.toolId ? toolMap.get(l.toolId) ?? null : null,
      toolGroupId:   l.toolGroupId ? groupMap.get(l.toolGroupId) ?? null : null,
      subcategoryId: l.subcategoryId ? iSubMap.get(l.subcategoryId) ?? null : null,
      label: l.label?.trim() || null,
    };
    // A line whose tool or group didn't come across would be an empty line
    if ((l.kind === "TOOL" && !mapped.toolId) || (l.kind === "TOOL_GROUP" && !mapped.toolGroupId)) { lostLines++; continue; }
    if (lineBuckets.take(lineKey(mapped))) { skip.packLines++; continue; }
    packLines.push({
      id: newId(), teamId, ...mapped,
      toolName: mapped.toolGroupId ? groupNames.get(mapped.toolGroupId) ?? null : null,
      quantity: l.quantity, notes: l.notes, sortOrder: nextSort + l.sortOrder,
    });
    add.packLines++;
  }
  if (lostLines) notes.push(`${lostLines} pack list line${lostLines === 1 ? "" : "s"} for a tool that isn't in the zip ${lostLines === 1 ? "was" : "were"} left out.`);

  const retagged = tools.filter((x) => x.retag).length + inventoryItems.filter((x) => x.retag).length;
  if (retagged) {
    notes.push(retagged === 1
      ? "1 tool or inventory item has a tag that something else here already has, so it gets a new one."
      : `${retagged} tools and inventory items have tags that other things here already have, so they get new ones.`);
  }
  const recoded = locations.filter((l) => !l.code).length;
  if (recoded) notes.push(`${recoded} location${recoded === 1 ? " has a code" : "s have codes"} another location already has here, so ${recoded === 1 ? "it gets a new one" : "they get new ones"}.`);

  const photoKeys = new Set(data.photos.map((p) => p.key));
  const needed = new Set<string>();
  for (const r of [...toolGroups, ...tools, ...inventoryItems]) if (r.photo && photoKeys.has(r.photo)) needed.add(r.photo);

  return {
    summary: { add, skip, photoKeys: [...needed], notes },
    seasonId: season?.id ?? null,
    toolSubcategories, inventorySubcategories, toolGroups, locations, tools, inventoryItems, packLines,
    groupsWithNewTools: [...groupsWithNewTools],
  };
}

// ── Adding it ────────────────────────────────────────────────────────────────────

const CHUNK = 500;
async function inChunks<T>(rows: T[], write: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await write(rows.slice(i, i + CHUNK));
}

/**
 * Add the plan's rows. Photos: key → the address of a photo already uploaded for this team (by
 * the photos route); a key without one leaves the thing without a photo. Call in a transaction.
 */
export async function applyPlan(db: Db, teamId: string, plan: ImportPlan, photoUrls: Record<string, string>) {
  // Only this team's stored photos
  const ids = [...new Set(Object.values(photoUrls).map((u) => storedPhotoId(u)).filter((x): x is string => !!x))];
  const mine = new Set((await db.storedPhoto.findMany({ where: { teamId, id: { in: ids } }, select: { id: true } })).map((p) => p.id));
  const image = (key: string | null) => {
    const url = key ? photoUrls[key] : undefined;
    const pid = storedPhotoId(url);
    return pid && mine.has(pid) ? `/api/photos/${pid}` : null;
  };

  // Codes and tags the zip's things keep, then new ones above every one in use
  await bumpCounters(db, teamId, {
    LOC: plan.locations.flatMap((l) => (l.code ? [l.code] : [])),
    TOOL: plan.tools.flatMap((t) => (t.assetTag ? [t.assetTag] : [])),
    INV: plan.inventoryItems.flatMap((i) => (i.stockTag ? [i.stockTag] : [])),
  });
  const needCodes = plan.locations.filter((l) => !l.code);
  const fresh = needCodes.length ? await allocateLocationCodes(db, teamId, needCodes.length) : [];
  const codeFor = new Map(needCodes.map((l, i) => [l.id, fresh[i]]));

  await inChunks(plan.toolSubcategories, (data) => db.toolSubcategory.createMany({ data }));
  await inChunks(plan.inventorySubcategories, (data) => db.inventorySubcategory.createMany({ data }));
  await inChunks(plan.toolGroups, (rows) => db.toolGroup.createMany({ data: rows.map(({ photo, ...g }) => ({ ...g, image: image(photo) })) }));
  // Toolboxes before their drawers (a drawer points at its toolbox)
  const locRows = plan.locations.map((l) => ({ ...l, code: l.code ?? codeFor.get(l.id)! }));
  await inChunks(locRows.filter((l) => !l.parentId || !plan.locations.some((p) => p.id === l.parentId)), (data) => db.toolLocation.createMany({ data }));
  await inChunks(locRows.filter((l) => l.parentId && plan.locations.some((p) => p.id === l.parentId)), (data) => db.toolLocation.createMany({ data }));
  // Tools and items whose tag was something else's here get the next free ones (above every
  // tag in use, the counters having just been raised)
  const toolTags = await allocateToolTags(db, teamId, plan.tools.filter((t) => t.retag).length);
  const stockTags = await allocateStockTags(db, teamId, plan.inventoryItems.filter((i) => i.retag).length);
  await inChunks(plan.tools, (rows) => db.tool.createMany({
    data: rows.map(({ photo, retag, ...t }) => ({ ...t, assetTag: retag ? toolTags.shift()! : t.assetTag, image: image(photo) })),
  }));
  await inChunks(plan.inventoryItems, (rows) => db.baseInventoryItem.createMany({
    data: rows.map(({ photo, retag, ...i }) => ({ ...i, stockTag: retag ? stockTags.shift()! : i.stockTag, image: image(photo) })),
  }));
  await inChunks(plan.packLines, (data) => db.packListItem.createMany({ data }));

  // A group is archived when none of its tools are in use
  for (const groupId of plan.groupsWithNewTools) {
    const active = await db.tool.count({ where: { groupId, retired: false } });
    await db.toolGroup.updateMany({ where: { id: groupId }, data: { archived: active === 0 } });
  }
  // New tags and codes the team makes start after the imported ones
  await bumpCounters(db, teamId, { LOC: [], TOOL: [], INV: [] });
}

/** The team's next n INV codes */
async function allocateStockTags(db: Db, teamId: string, n: number): Promise<string[]> {
  if (!n) return [];
  const t = await db.team.update({ where: { id: teamId }, data: { nextStockNumber: { increment: n } }, select: { nextStockNumber: true } });
  return Array.from({ length: n }, (_, i) => formatStockTag(t.nextStockNumber - n + i));
}

/**
 * The team's next TOOL-, LOC- and INV- numbers come after every one in use (and these about to
 * be). Numbers past 9 digits (a tag typed by hand) are ignored: the counters are 32-bit.
 */
async function bumpCounters(db: Db, teamId: string, coming: { LOC: string[]; TOOL: string[]; INV: string[] }) {
  const top = (prefix: keyof typeof coming) =>
    1 + Math.max(0, ...coming[prefix].map((c) => Number(new RegExp(`^${prefix}-([0-9]{1,9})$`, "i").exec(c.trim())?.[1] ?? 0)));
  await db.$executeRaw`
    UPDATE "Team" t SET
      "nextToolNumber" = GREATEST(t."nextToolNumber", ${top("TOOL")}, 1 + COALESCE((
        SELECT max(substring("assetTag" from '^TOOL-([0-9]{1,9})$')::int) FROM "Tool" WHERE "teamId" = t."id" AND "assetTag" ~ '^TOOL-[0-9]{1,9}$'), 0)),
      "nextLocationNumber" = GREATEST(t."nextLocationNumber", ${top("LOC")}, 1 + COALESCE((
        SELECT max(substring("code" from '^LOC-([0-9]{1,9})$')::int) FROM "ToolLocation" WHERE "teamId" = t."id" AND "code" ~ '^LOC-[0-9]{1,9}$'), 0)),
      "nextStockNumber" = GREATEST(t."nextStockNumber", ${top("INV")}, 1 + COALESCE((
        SELECT max(substring(bi."stockTag" from '^INV-([0-9]{1,9})$')::int) FROM "BaseInventoryItem" bi JOIN "Season" s ON s."id" = bi."seasonId"
        WHERE s."teamId" = t."id" AND bi."stockTag" ~ '^INV-[0-9]{1,9}$'), 0))
    WHERE t."id" = ${teamId}`;
}
