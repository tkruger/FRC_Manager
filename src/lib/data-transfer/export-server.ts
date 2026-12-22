// Exporting a team's tools, locations, packing plan and inventory (active season) as a zip,
// streamed so a team with lots of photos isn't held in memory or over the response size limit.
// Server-only.

import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import type { Prisma, PrismaClient } from "@/generated/prisma";
import { storedPhotoId } from "@/lib/photos";
import { sniffImage } from "@/lib/security/uploads";
import {
  DATA_FILE, FORMAT, FORMAT_VERSION, MAX_PHOTO_BYTES, PHOTO_DIR,
  type PhotoEntry, type TransferData,
} from "./format";

type Db = PrismaClient | Prisma.TransactionClient;

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Where each photo's bytes come from: the database, or an older Vercel Blob upload */
export type PhotoSource = { kind: "stored"; id: string } | { kind: "blob"; url: string };

/** The rows, with each photo address swapped for a key; and where to read each key's photo */
export async function loadExport(db: Db, teamId: string): Promise<{ data: TransferData; sources: Map<string, PhotoSource> }> {
  const [team, season] = await Promise.all([
    db.team.findUniqueOrThrow({ where: { id: teamId }, select: { teamNumber: true, name: true } }),
    db.season.findFirst({ where: { teamId, isActive: true }, select: { id: true, name: true, year: true } }),
  ]);
  const [toolSubcategories, toolGroups, locations, tools, packLines, inventorySubcategories, items] = await Promise.all([
    db.toolSubcategory.findMany({ where: { teamId }, select: { id: true, toolType: true, name: true }, orderBy: { name: "asc" } }),
    db.toolGroup.findMany({
      where:   { teamId },
      orderBy: { name: "asc" },
      select:  {
        id: true, name: true, toolType: true, subcategoryId: true, description: true, image: true, requiresCertification: true,
        certificationName: true, maintenanceIntervalDays: true, replacementCost: true, partNumber: true, preferredVendor: true,
        productUrl: true, archived: true,
      },
    }),
    db.toolLocation.findMany({
      where:   { teamId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select:  { id: true, name: true, code: true, kind: true, parentId: true, sortOrder: true, travels: true, notes: true },
    }),
    db.tool.findMany({
      where:   { teamId },
      orderBy: [{ assetTag: "asc" }, { createdAt: "asc" }],
      select:  {
        id: true, groupId: true, manufacturer: true, model: true, assetTag: true, serialNumber: true, homeLocation: true,
        homeLocationId: true, space: true, condition: true, lastMaintenanceDate: true, nextMaintenanceDue: true, image: true,
        notes: true, retired: true,
      },
    }),
    db.packListItem.findMany({
      where:   { teamId, archivedAt: null },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select:  { id: true, kind: true, locationId: true, toolId: true, toolGroupId: true, subcategoryId: true, label: true, quantity: true, notes: true, sortOrder: true },
    }),
    db.inventorySubcategory.findMany({ where: { teamId }, select: { id: true, category: true, name: true }, orderBy: { name: "asc" } }),
    season
      ? db.baseInventoryItem.findMany({
          where:   { seasonId: season.id },
          orderBy: [{ name: "asc" }, { createdAt: "asc" }],
          select:  {
            id: true, name: true, partNumber: true, category: true, subcategoryId: true, itemType: true, description: true,
            unitOfMeasure: true, currentStock: true, minStockThreshold: true, reorderQuantity: true, preferredSupplier: true,
            alternateSupplier: true, supplierLeadDays: true, unitCost: true, isKopItem: true, kopSeason: true,
            isFirstChoiceItem: true, firstChoiceCreditCost: true, fairMarketValue: true, storageLocation: true, image: true,
            notes: true, amountLeft: true, stockTag: true, archived: true, retiredAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  // Each photo once, however many things show it
  const sources = new Map<string, PhotoSource>();
  const keyOf = new Map<string, string>();
  const photo = (image: string | null): string | null => {
    if (!image) return null;
    const known = keyOf.get(image);
    if (known) return known;
    const id = storedPhotoId(image);
    let key: string;
    if (id) {
      key = id;
      sources.set(key, { kind: "stored", id });
    } else if (/^https:\/\/[^/]+\.public\.blob\.vercel-storage\.com\//.test(image)) {
      key = `blob${sources.size + 1}`;
      sources.set(key, { kind: "blob", url: image });
    } else {
      return null;
    }
    keyOf.set(image, key);
    return key;
  };

  const data: TransferData = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    team: { number: team.teamNumber, name: team.name },
    season: season ? { name: season.name, year: season.year } : null,
    toolSubcategories,
    toolGroups: toolGroups.map(({ image, ...g }) => ({ ...g, photo: photo(image) })),
    locations,
    tools: tools.map(({ image, lastMaintenanceDate, nextMaintenanceDue, ...t }) => ({
      ...t, lastMaintenanceDate: iso(lastMaintenanceDate), nextMaintenanceDue: iso(nextMaintenanceDue), photo: photo(image),
    })),
    packLines,
    inventorySubcategories,
    inventoryItems: items.map(({ image, retiredAt, ...i }) => ({ ...i, retiredAt: iso(retiredAt), photo: photo(image) })),
    photos: [],
  };
  return { data, sources };
}

/** Another file for the zip (the full team export: team-export.ts) */
export interface ExtraFile { path: string; text?: string; bytes?: Uint8Array }

/** How many stored photos are read from the database at a time (each can be a few MB) */
const PHOTO_BATCH = 10;

/**
 * The zip, as a stream: the photos (each read only when the download is ready for more), then
 * data.json listing the ones that made it. A photo that can't be read is left out, and the
 * things showing it go without.
 */
export function exportZipStream(db: Db, teamId: string, data: TransferData, sources: Map<string, PhotoSource>, extras?: () => AsyncIterable<ExtraFile>): ReadableStream<Uint8Array> {
  const queue: Uint8Array[] = [];
  let finished = false;
  let failed: Error | null = null;
  const zip = new Zip((err, chunk, final) => {
    if (err) { failed = err; return; }
    queue.push(chunk);
    if (final) finished = true;
  });
  const included: PhotoEntry[] = [];
  const addPhoto = (key: string, bytes: Uint8Array, contentType: string, thumb: Uint8Array | null) => {
    const file = `${PHOTO_DIR}${key}.${EXT[contentType]}`;
    const f = new ZipPassThrough(file); // photos are compressed already
    zip.add(f);
    f.push(bytes, true);
    let thumbFile: string | null = null;
    if (thumb?.length) {
      thumbFile = `${PHOTO_DIR}${key}.thumb.jpg`;
      const t = new ZipPassThrough(thumbFile);
      zip.add(t);
      t.push(thumb, true);
    }
    included.push({ key, file, thumb: thumbFile, contentType });
  };

  async function* steps() {
    if (extras) for await (const x of extras()) {
      const f = x.text !== undefined ? new ZipDeflate(x.path, { level: 6 }) : new ZipPassThrough(x.path);
      zip.add(f);
      f.push(x.text !== undefined ? strToU8(x.text) : x.bytes ?? new Uint8Array(), true);
      yield;
    }
    const stored = [...sources].flatMap(([key, s]) => (s.kind === "stored" ? [{ key, id: s.id }] : []));
    for (let i = 0; i < stored.length; i += PHOTO_BATCH) {
      const batch = stored.slice(i, i + PHOTO_BATCH);
      // Only this team's photos
      const rows = await db.storedPhoto.findMany({
        where:  { teamId, id: { in: batch.map((b) => b.id) } },
        select: { id: true, contentType: true, data: true, thumb: true },
      });
      for (const r of rows) {
        if (!EXT[r.contentType]) continue;
        addPhoto(r.id, new Uint8Array(r.data), r.contentType, r.thumb ? new Uint8Array(r.thumb) : null);
      }
      yield;
    }
    // Older photos on Vercel Blob: copied into the zip, so the import stores them like any other
    for (const [key, s] of sources) {
      if (s.kind !== "blob") continue;
      try {
        const res = await fetch(s.url, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const kind = sniffImage(bytes);
        if (!kind || bytes.length > MAX_PHOTO_BYTES) continue;
        addPhoto(key, bytes, kind.type, null);
      } catch {
        // Left out; the things showing it go without
      }
      yield;
    }
    // Things whose photo couldn't be read go without one
    const ok = new Set(included.map((p) => p.key));
    const keep = <T extends { photo: string | null }>(r: T): T => (r.photo && !ok.has(r.photo) ? { ...r, photo: null } : r);
    const out: TransferData = {
      ...data,
      toolGroups: data.toolGroups.map(keep),
      tools: data.tools.map(keep),
      inventoryItems: data.inventoryItems.map(keep),
      photos: included,
    };
    const json = new ZipDeflate(DATA_FILE, { level: 6 });
    zip.add(json);
    json.push(strToU8(JSON.stringify(out)), true);
    zip.end();
  }

  const it = steps();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (!queue.length && !finished && !failed) {
          const r = await it.next();
          if (r.done && !queue.length && !finished) throw new Error("The zip ended early");
        }
        if (failed) throw failed;
        while (queue.length) controller.enqueue(queue.shift()!);
        if (finished) controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
    async cancel() {
      await it.return(undefined);
    },
  });
}
