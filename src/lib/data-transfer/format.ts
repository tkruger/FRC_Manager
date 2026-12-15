// The data transfer zip: a team's tools, locations, packing plan and inventory, with their photos,
// for copying real data onto the test site. This version of the site only exports (version 1,
// format-v1.ts); the test site imports it.
//
//   data.json             everything (ids are this site's; they're only used to link rows to each
//                         other — an import makes new ones)
//   photos/<key>.<ext>    each photo once, however many things show it
//   photos/<key>.thumb.jpg  its small version for lists, when it has one

export const FORMAT = "frc-manager-data";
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

export interface InventorySubcategoryRow { id: string; category: string; name: string }
export interface InventoryItemRow {
  id: string; name: string; partNumber: string | null; category: string; subcategoryId: string | null; itemType: string;
  description: string | null; unitOfMeasure: string; currentStock: number; minStockThreshold: number; reorderQuantity: number;
  preferredSupplier: string | null; alternateSupplier: string | null; supplierLeadDays: number | null; unitCost: number | null;
  isKopItem: boolean; kopSeason: number | null; isFirstChoiceItem: boolean; firstChoiceCreditCost: number | null;
  fairMarketValue: number | null; storageLocation: string | null; photo: string | null; notes: string | null;
  amountLeft: string | null; stockTag: string | null; archived: boolean; retiredAt: string | null;
}

/** Largest photo the zip carries (what the app's own uploads allow) */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
