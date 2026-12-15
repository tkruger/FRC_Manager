// Version 1 of the data transfer zip: what FRC Manager 1.25 exports, before tool groups and
// containers. Tools each carry their own name and type, locations are a flat list, and pack list
// lines name a tool. The test site's import turns it into the current layout the same way the
// tool groups and containers updates turn the real site's data (see upgrade-v1.ts).
//
// Same zip as later versions: data.json, and each photo once under photos/.

import type { InventoryItemRow, InventorySubcategoryRow, PhotoEntry } from "./format";

export const FORMAT_V1 = 1;

export interface LocationRowV1 {
  id: string; name: string; code: string;
  /** Something was packed into it for a competition (so it travels) */
  packedInto: boolean;
  createdAt: string;
}
export interface ToolRowV1 {
  id: string; name: string; toolType: string; manufacturer: string | null; model: string | null; assetTag: string | null;
  serialNumber: string | null; homeLocation: string | null; space: string; condition: string;
  requiresCertification: boolean; certificationName: string | null; maintenanceIntervalDays: number | null; replacementCost: number | null;
  lastMaintenanceDate: string | null; nextMaintenanceDue: string | null; photo: string | null; notes: string | null; retired: boolean;
  createdAt: string; updatedAt: string;
}
export interface PackLineRowV1 {
  id: string;
  /** Any tools with this name count toward it */
  toolName: string | null;
  /** Anything else, ticked off by hand */
  label: string | null;
  quantity: number; notes: string | null; sortOrder: number; createdAt: string;
}

export interface TransferDataV1 {
  format: "frc-manager-data";
  version: typeof FORMAT_V1;
  exportedAt: string;
  team: { number: number; name: string };
  /** The season the inventory came from (inventory is kept per season) */
  season: { name: string; year: number } | null;
  locations: LocationRowV1[];
  tools: ToolRowV1[];
  packLines: PackLineRowV1[];
  inventorySubcategories: InventorySubcategoryRow[];
  inventoryItems: InventoryItemRow[];
  photos: PhotoEntry[];
}
