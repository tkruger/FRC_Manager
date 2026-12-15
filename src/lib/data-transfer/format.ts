// The data transfer zip: a team's tools, locations, packing plan and inventory, with their photos,
// for copying real data onto the test site. Shared by the server (export, import) and the page
// (reading the zip before importing).
//
//   data.json             everything below (ids are the source site's; they're only used to link
//                         rows to each other — an import makes new ones)
//   photos/<key>.<ext>    each photo once, however many things show it
//   photos/<key>.thumb.jpg  its small version for lists, when it has one

export const FORMAT = "frc-manager-data";
/** 2: with tool groups and containers. Version 1 (FRC Manager 1.25, format-v1.ts) still imports. */
export const FORMAT_VERSION = 2;
export const DATA_FILE = "data.json";
export const PHOTO_DIR = "photos/";

/** A photo in the zip; rows point to it by key (the `photo` field) */
export interface PhotoEntry {
  key: string;
  /** Path in the zip */
  file: string;
  /** Its small version, if it has one */
  thumb: string | null;
  contentType: string;
}

export interface ToolSubcategoryRow { id: string; toolType: string; name: string }
export interface ToolGroupRow {
  id: string; name: string; toolType: string; subcategoryId: string | null; description: string | null; photo: string | null;
  requiresCertification: boolean; certificationName: string | null; maintenanceIntervalDays: number | null; replacementCost: number | null;
  partNumber: string | null; preferredVendor: string | null; productUrl: string | null; archived: boolean;
}
export interface LocationRow { id: string; name: string; code: string; kind: string; parentId: string | null; sortOrder: number; travels: boolean; notes: string | null }
export interface ToolRow {
  id: string; groupId: string; manufacturer: string | null; model: string | null; assetTag: string | null; serialNumber: string | null;
  homeLocation: string | null; homeLocationId: string | null; space: string; condition: string;
  lastMaintenanceDate: string | null; nextMaintenanceDue: string | null; photo: string | null; notes: string | null; retired: boolean;
}
export interface PackLineRow {
  id: string; kind: string; locationId: string | null; toolId: string | null; toolGroupId: string | null; subcategoryId: string | null;
  label: string | null; quantity: number; notes: string | null; sortOrder: number;
}
export interface InventorySubcategoryRow { id: string; category: string; name: string }
export interface InventoryItemRow {
  id: string; name: string; partNumber: string | null; category: string; subcategoryId: string | null; itemType: string;
  description: string | null; unitOfMeasure: string; currentStock: number; minStockThreshold: number; reorderQuantity: number;
  preferredSupplier: string | null; alternateSupplier: string | null; supplierLeadDays: number | null; unitCost: number | null;
  isKopItem: boolean; kopSeason: number | null; isFirstChoiceItem: boolean; firstChoiceCreditCost: number | null;
  fairMarketValue: number | null; storageLocation: string | null; photo: string | null; notes: string | null;
  amountLeft: string | null; stockTag: string | null; archived: boolean; retiredAt: string | null;
}

export interface TransferData {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  team: { number: number; name: string };
  /** The season the inventory came from (inventory is kept per season) */
  season: { name: string; year: number } | null;
  toolSubcategories: ToolSubcategoryRow[];
  toolGroups: ToolGroupRow[];
  locations: LocationRow[];
  tools: ToolRow[];
  /** The pack list as it is now (lines taken off it are left out) */
  packLines: PackLineRow[];
  inventorySubcategories: InventorySubcategoryRow[];
  inventoryItems: InventoryItemRow[];
  photos: PhotoEntry[];
}

/** What an import adds, and what it leaves alone because the site already has it */
export interface ImportCounts {
  toolSubcategories: number;
  toolGroups: number;
  locations: number;
  tools: number;
  packLines: number;
  inventorySubcategories: number;
  inventoryItems: number;
}
export interface ImportPlanSummary {
  add: ImportCounts;
  skip: ImportCounts;
  /** Photos the new things need (keys in the zip) */
  photoKeys: string[];
  /** Things to tell the person (no active season for the inventory, …) */
  notes: string[];
}

export const COUNT_LABELS: Record<keyof ImportCounts, string> = {
  toolSubcategories: "Tool sub-categories",
  toolGroups: "Tool groups",
  locations: "Locations",
  tools: "Tools",
  packLines: "Pack list lines",
  inventorySubcategories: "Inventory sub-categories",
  inventoryItems: "Inventory items",
};

/** Largest photo an import takes (what the app's own uploads allow) */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
/** Largest small version of a photo */
export const MAX_THUMB_BYTES = 300 * 1024;
