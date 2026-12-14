"use client";

import { Fragment, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { GripVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Th, Td } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { CardLink, ExpandToggle, FolderBar, FolderTree, Thumb, buildFolders, filterControlCls, folderKey, useFolderTree } from "@/components/folders/FolderTree";
import { cn, formatCurrency } from "@/lib/utils";
import { groupKey, isPartial, stockText } from "@/lib/inventory/units";
import { CATEGORY_OPTIONS, CLOSED_FOLDERS_COOKIE, TYPE_OPTIONS, categoryLabel, typeLabel } from "@/lib/inventory/categories";
import { moveToCategoryAction } from "@/app/actions/inventory";
import { AcquireButton } from "./AcquireButton";
import type { SubcategoryOption } from "./CategoryFields";

interface Item {
  id: string;
  name: string;
  partNumber: string | null;
  category: string;
  subcategoryId: string | null;
  itemType: string;
  currentStock: number;
  minStockThreshold: number;
  unitOfMeasure: string;
  storageLocation: string | null;
  unitCost: number | null;
  reorderQuantity: number | null;
  preferredSupplier: string | null;
  image: string | null;
  stockTag: string | null;
  amountLeft: string | null;
  /** Retired — shown only when retired items are revealed */
  archived: boolean;
}

interface Props {
  items:         Item[];
  robots:        { id: string; displayName: string }[];
  /** The team's sub-categories (sub-folders) */
  subcategories: SubcategoryOption[];
  emptyMessage:  string;
  /** May sort items into folders (drag them between folders) */
  canSort:       boolean;
  /** "Show retired items" link, when there are any */
  retiredToggle?: { showing: boolean; count: number; href: string };
  /** Folders this person closed (from their cookie) */
  initialClosed: string[];
}

/** The location filter's choice for entries with no location */
const NO_LOCATION = "\u0000none";

function stockVariant(item: Item): "danger" | "warning" | "success" | "info" {
  if (isPartial(item)) return item.currentStock > 0 ? "info" : "danger";
  if (item.currentStock === 0) return "danger";
  if (item.minStockThreshold > 0 && item.currentStock <= item.minStockThreshold) return "warning";
  return "success";
}

/** What a material has on hand in total: "10 foot + 2 partial" */
function groupStock(list: Item[]) {
  const full = list.filter((i) => !isPartial(i)).reduce((s, i) => s + i.currentStock, 0);
  const partials = list.filter(isPartial).reduce((s, i) => s + i.currentStock, 0);
  const unit = list.find((i) => !isPartial(i))?.unitOfMeasure.toLowerCase() ?? "";
  return [full > 0 || !partials ? `${full} ${unit}` : null, partials ? `${partials} partial` : null].filter(Boolean).join(" + ");
}

type Group = Item[];

/**
 * Inventory in folders by category, and sub-folders by sub-category (an item doesn't need one). Inside,
 * entries with the same name — the full stock and its partial pieces — are one material: a row you can
 * open to see its entries. Editors sort items by dragging them to another folder or sub-folder (on
 * phones: touch and hold, then drag); the whole material moves together.
 */
export function InventoryTableClient({ items, robots, subcategories, emptyMessage, canSort, retiredToggle, initialClosed }: Props) {
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [type, setType] = useState("");
  const [, startMove] = useTransition();

  // Moved items show in their new folder straight away
  const [shown, moveShown] = useOptimistic(items, (state, m: { key: string; category: string; subId: string | null }) =>
    state.map((i) => (groupKey(i.name) === m.key ? { ...i, category: m.category, subcategoryId: m.subId } : i)));

  /** Move the material `itemId` belongs to into a folder or sub-folder (mouse and touch dragging both end here) */
  function move(itemId: string, category: string, subId: string | null) {
    const item = shown.find((i) => i.id === itemId);
    if (!item || (item.category === category && (item.subcategoryId ?? null) === subId)) return;
    const where = subId ? `${categoryLabel(category)} › ${subcategories.find((s) => s.id === subId)?.name ?? ""}` : categoryLabel(category);
    startMove(async () => {
      moveShown({ key: groupKey(item.name), category, subId });
      const res = await moveToCategoryAction(itemId, category, subId);
      if (res.success) toast.success(`Moved ${item.name} to ${where}`);
      else toast.error(res.error ?? "Couldn't move it.");
    });
  }

  // Filters
  const q = search.trim().toLowerCase();
  const filtering = !!(q || location || type);

  const tree = useFolderTree({
    cookie: CLOSED_FOLDERS_COOKIE, cookiePath: "/inventory", initialClosed, canSort, filtering,
    target: "inv-folder", onMove: move,
  });
  const { dragging, mouseDrag, dragSource, touchSource } = tree;

  const locations = [...new Set(items.map((i) => i.storageLocation?.trim()).filter((v): v is string => !!v))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const hasUnplaced = items.some((i) => !i.storageLocation?.trim());
  const subName = new Map(subcategories.map((s) => [s.id, s.name]));
  const displayed = shown.filter((i) =>
    (!q || [i.name, i.partNumber, i.storageLocation, i.stockTag, i.amountLeft, i.subcategoryId && subName.get(i.subcategoryId)].some((v) => (v || "").toLowerCase().includes(q))) &&
    (!location || (location === NO_LOCATION ? !i.storageLocation?.trim() : i.storageLocation?.trim() === location)) &&
    (!type || i.itemType === type));

  // Materials (same-name groups); full stock first, then partial pieces. A material sits where its first entry is filed.
  const groupMap = new Map<string, Item[]>();
  for (const i of displayed) groupMap.set(groupKey(i.name), [...(groupMap.get(groupKey(i.name)) ?? []), i]);
  for (const list of groupMap.values()) list.sort((a, b) => Number(isPartial(a)) - Number(isPartial(b)) || a.name.localeCompare(b.name));

  const visible = buildFolders<Group>({
    folders:    CATEGORY_OPTIONS,
    subfolders: subcategories.map((s) => ({ id: s.id, name: s.name, folder: s.category })),
    groups:     [...groupMap.values()],
    folderOf:   (list) => list[0].category,
    subOf:      (list) => list[0].subcategoryId,
    compare:    (a, b) => a[0].name.localeCompare(b[0].name),
    dragging:   !!dragging,
  });
  const isGroupOpen = (list: Group) => tree.isGroupOpen(groupKey(list[0].name));

  // A piece opens its full-stock item's page, scrolled to it (that's where pieces are managed)
  const parentOf = (list: Group) => list.find((x) => !isPartial(x) && !x.archived) ?? list.find((x) => !isPartial(x)) ?? null;
  const hrefOf = (item: Item) => {
    const parent = isPartial(item) ? groupMap.get(groupKey(item.name))?.find((x) => !isPartial(x) && !x.archived) : null;
    return parent ? `/inventory/${parent.id}#piece-${item.id}` : `/inventory/${item.id}`;
  };
  const groupHref = (list: Group) => `/inventory/${(parentOf(list) ?? list[0]).id}`;
  const detailOf = (item: Item, inGroup: boolean) =>
    [isPartial(item) && item.amountLeft && `${item.amountLeft} left`, item.partNumber && !inGroup && item.partNumber, item.stockTag].filter(Boolean).join(" · ") || "—";

  /** The open / close toggle of a material with several entries */
  const groupToggle = (list: Group) => {
    const open = isGroupOpen(list);
    return (
      <ExpandToggle open={open} disabled={filtering} onToggle={() => tree.toggleGroup(groupKey(list[0].name))}
        label={open ? `Hide the entries of ${list[0].name}` : `Show the ${list.length} entries of ${list[0].name}`} />
    );
  };

  // ── Computers ──
  const row = (item: Item, inGroup: boolean, indent: boolean) => (
    <tr key={item.id} {...dragSource(item.id)}
      className={cn("frc-tr group transition-colors", item.archived && "opacity-60", dragging === item.id && "opacity-40", mouseDrag && "cursor-grab")}>
      <Td className="whitespace-normal">
        <div className={cn("flex items-center gap-3", indent && "pl-6", inGroup && "pl-14")}>
          {mouseDrag && <GripVertical aria-hidden className="-ml-2 h-4 w-4 shrink-0 text-(--color-text-disabled) opacity-0 group-hover:opacity-100" />}
          <Thumb src={item.image} name={item.name} />
          <Link href={hrefOf(item)} draggable={false} className="min-w-0">
            <span className="block font-medium text-(--color-secondary) group-hover:text-(--color-primary) group-hover:underline transition-colors">
              {inGroup ? (isPartial(item) ? "Partial piece" : "Full stock") : item.name}
              {item.archived && <Badge variant="neutral" className="ml-2 text-xs">Retired</Badge>}
            </span>
            <span className="block text-small text-(--color-text-secondary)">{detailOf(item, inGroup)}</span>
          </Link>
        </div>
      </Td>
      <Td><span className="text-(--color-text-secondary)">{typeLabel(item.itemType)}</span></Td>
      <Td right><Badge variant={stockVariant(item)}>{stockText(item)}</Badge></Td>
      <Td right className="text-(--color-text-secondary)">{isPartial(item) ? "—" : item.minStockThreshold}</Td>
      <Td>{item.storageLocation ?? "—"}</Td>
      <Td right>{formatCurrency(item.unitCost)}</Td>
      <Td>
        {!item.archived && item.currentStock > 0 && (
          <AcquireButton itemId={item.id} itemName={item.name} robots={robots} maxQty={item.currentStock} />
        )}
      </Td>
    </tr>
  );

  const groupRows = (list: Group, indent: boolean) => {
    if (list.length === 1) return row(list[0], false, indent);
    const first = list[0];
    const locs = [...new Set(list.map((i) => i.storageLocation).filter(Boolean))];
    return (
      <Fragment key={groupKey(first.name)}>
        <tr {...dragSource(first.id)} className={cn("frc-tr group transition-colors", dragging === first.id && "opacity-40", mouseDrag && "cursor-grab")}>
          <Td className="whitespace-normal">
            <span className={cn("flex items-center gap-3", indent && "pl-6")}>
              {mouseDrag && <GripVertical aria-hidden className="-ml-2 h-4 w-4 shrink-0 text-(--color-text-disabled) opacity-0 group-hover:opacity-100" />}
              <Thumb src={list.find((i) => i.image)?.image ?? null} name={first.name} />
              <Link href={groupHref(list)} draggable={false} className="min-w-0">
                <span className="block font-medium text-(--color-secondary) group-hover:text-(--color-primary) group-hover:underline transition-colors">{first.name}</span>
                <span className="block text-small text-(--color-text-secondary)">{list.length} entries{first.partNumber ? ` · ${first.partNumber}` : ""}</span>
              </Link>
              {groupToggle(list)}
            </span>
          </Td>
          <Td><span className="text-(--color-text-secondary)">{typeLabel(first.itemType)}</span></Td>
          <Td right><span className="text-sm font-medium text-(--color-text-primary) whitespace-nowrap">{groupStock(list)}</span></Td>
          <Td />
          <Td className="whitespace-normal">{locs.length ? locs.join(", ") : "—"}</Td>
          <Td /><Td />
        </tr>
        {isGroupOpen(list) && list.map((i) => row(i, true, indent))}
      </Fragment>
    );
  };

  // ── Phones ──
  const groupCard = (list: Group) => {
    const first = list[0];
    const many = list.length > 1;
    return (
      <li key={groupKey(first.name)} {...touchSource(first.id)}
        className={cn("card p-0 overflow-hidden", canSort && "select-none [-webkit-touch-callout:none] [&_*]:[-webkit-user-drag:none]", dragging === first.id && "opacity-40")}>
        {many ? (
          <>
            <div className="flex items-center gap-3 px-4 py-3">
              <Thumb src={list.find((i) => i.image)?.image ?? null} name={first.name} />
              <CardLink href={groupHref(list)} className="min-w-0 flex-1">
                <span className="block break-words font-medium text-(--color-secondary)">{first.name}</span>
                <span className="block text-small text-(--color-text-secondary)">{groupStock(list)} · {list.length} entries</span>
              </CardLink>
              {groupToggle(list)}
            </div>
            {isGroupOpen(list) && (
              <ul className="divide-y divide-(--color-border) border-t border-(--color-border) bg-(--color-surface-overlay)">
                {list.map((item) => entry(item, true))}
              </ul>
            )}
          </>
        ) : (
          <ul>{entry(first, false)}</ul>
        )}
      </li>
    );
  };
  const entry = (item: Item, inGroup: boolean) => (
    <li key={item.id} className={cn("flex items-center gap-3 px-4 py-3", item.archived && "opacity-60")}>
      <Thumb src={item.image} name={item.name} />
      <CardLink href={hrefOf(item)} className="min-w-0 flex-1">
        <span className="block break-words font-medium text-(--color-secondary)">
          {inGroup ? (isPartial(item) ? "Partial piece" : "Full stock") : item.name}
        </span>
        <span className="block break-words text-small text-(--color-text-secondary)">
          {[isPartial(item) && item.amountLeft && `${item.amountLeft} left`, item.storageLocation, item.stockTag].filter(Boolean).join(" · ")}
        </span>
        <span className="mt-1 block"><Badge variant={stockVariant(item)}>{stockText(item)}</Badge></span>
      </CardLink>
    </li>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search items, labels, locations…"
          className={cn(filterControlCls, "w-full sm:max-w-xs")}
        />
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <select aria-label="Location" value={location} onChange={(e) => setLocation(e.target.value)} className={cn(filterControlCls, "min-w-0 sm:max-w-56")}>
            <option value="">All locations</option>
            {locations.map((l) => <option key={l} value={l}>{l}</option>)}
            {hasUnplaced && <option value={NO_LOCATION}>No location</option>}
          </select>
          <select aria-label="Item type" value={type} onChange={(e) => setType(e.target.value)} className={cn(filterControlCls, "min-w-0")}>
            <option value="">All types</option>
            {TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{typeLabel(t.value)}</option>)}
          </select>
        </div>
        {filtering && (
          <button type="button" onClick={() => { setSearch(""); setLocation(""); setType(""); }}
            className="text-sm text-(--color-secondary) hover:underline">Clear filters</button>
        )}
        {retiredToggle && (
          <Link href={retiredToggle.href} scroll={false}
            className="inline-flex items-center gap-2 text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)">
            <span aria-hidden className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${retiredToggle.showing ? "border-(--color-primary) bg-(--color-primary) text-white" : "border-(--color-border-strong)"}`}>
              {retiredToggle.showing ? "✓" : ""}
            </span>
            Show retired items ({retiredToggle.count})
          </Link>
        )}
      </div>
      {displayed.length > 0 && (
        <FolderBar tree={tree} folders={visible}
          allKeys={() => [...CATEGORY_OPTIONS.map((c) => c.value), ...subcategories.map((s) => folderKey(s.category, s.id))]}
          hint={canSort && <>
            <span className="sm:hidden">To sort an item, touch and hold it, then drag it onto a folder.</span>
            <span className="hidden sm:inline">To sort an item, drag it onto a folder. Its partial pieces move with it.</span>
          </>} />
      )}

      {displayed.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-body text-(--color-text-secondary)">
            {filtering ? "No items match these filters." : emptyMessage}
          </p>
        </div>
      ) : (
        <FolderTree<Group> tree={tree} folders={visible} card={groupCard} rows={groupRows} columns={7} warnFolder="UNCATEGORIZED"
          head={
            <tr>
              <Th>Item</Th><Th>Type</Th>
              <Th right>Stock</Th><Th right>Min</Th><Th>Location</Th>
              <Th right>Unit cost</Th><Th>Action</Th>
            </tr>
          } />
      )}
    </>
  );
}
