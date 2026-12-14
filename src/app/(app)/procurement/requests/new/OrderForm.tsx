"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency } from "@/lib/utils";
import { createOrderAction, editOrderAction, lookupProductAction, saveOrderDraftAction, splitOrderDraftAction } from "@/app/actions/orders";
import type { ProductChoice } from "@/lib/orders/lookup";
import { ProductPicker } from "./ProductPicker";
import { toast } from "@/components/ui/toast";
import { DESTINATION_OPTIONS, IMPORTANCE_OPTIONS } from "@/lib/orders/constants";
import { SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { ORDER_BUDGET_OPTIONS, BUDGET_CATEGORY_LABELS } from "@/lib/budget-categories";
import { parseOrderCsv } from "@/lib/orders/import-csv";
import { Scissors, Upload } from "lucide-react";
import { TOOL_TYPE_OPTIONS, toolGroupKey, toolTypeLabel, unitCount } from "@/lib/tools/folders";
import type { GroupOption } from "@/app/(app)/tools/tool-helpers";

interface Item {
  key:        number;
  /** Existing item (edit mode) */
  id?:        string;
  /** Its item ID or draft ID, shown on the card */
  ref?:       string;
  /** Existing item's status — Ordered and Arrived keep their price and quantity */
  status?:    string;
  link:       string;
  vendorName: string;
  name:       string;
  partNumber: string;
  unitCost:   string;
  quantity:   string;
  subTeam:    string;
  importance: string;
  reasoning:  string;
  notes:      string;
  /** "" = same as the order */
  budgetCategory: string;
  /** Where it goes when it arrives: NONE, INVENTORY or TOOLS */
  destination: string;
  /** Tools: the tool group its tools join; "" = the group named after the item (made if there's none) */
  toolGroupId: string;
  lookup:     "idle" | "loading" | "done" | "failed";
  /** Why the link couldn't be read, when the store said */
  lookupProblem?: string | null;
}

const inputCls =
  "w-full rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-2.5 py-2 text-sm focus:border-(--color-primary) focus:outline-none";

/**
 * The link inside whatever was pasted. Sharing from the Amazon app (and others) copies
 * "Product name https://a.co/d/…", not just the link.
 */
function extractUrl(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[).,!?]+$/, "") ?? null;
}

/** Ordered or arrived: what was paid — price and quantity can't change */
const isPaid = (i: { status?: string }) => i.status === "ORDERED" || i.status === "ARRIVED";

let nextKey = 1;
function blankItem(defaults?: Partial<Item>): Item {
  return {
    key: nextKey++, link: "", vendorName: "", name: "", partNumber: "", unitCost: "", quantity: "1",
    subTeam: defaults?.subTeam ?? "", importance: "ROUTINE", reasoning: "", notes: "", budgetCategory: "", destination: defaults?.destination ?? "NONE", toolGroupId: "", lookup: "idle",
  };
}

/** The form's own fields, as saved in a draft (drafts saved before tool groups have no toolGroupId) */
export type DraftItem = Omit<Item, "key" | "lookup" | "id" | "ref" | "toolGroupId"> & { toolGroupId?: string };

/** An item as saved in a draft */
const toDraftItem = (i: Item): DraftItem => ({
  link: i.link, vendorName: i.vendorName, name: i.name, partNumber: i.partNumber, unitCost: i.unitCost,
  quantity: i.quantity, subTeam: i.subTeam, importance: i.importance, reasoning: i.reasoning, notes: i.notes,
  budgetCategory: i.budgetCategory, destination: i.destination, toolGroupId: i.toolGroupId,
});

/** The tool group picker's options: each folder's groups, folders in their usual order */
function toolGroupFolders(groups: GroupOption[]) {
  return TOOL_TYPE_OPTIONS
    .map((t) => ({ label: t.label, groups: groups.filter((g) => g.toolType === t.value) }))
    .filter((f) => f.groups.length > 0);
}
const hasItemContent = (i: Item) => !!(i.name.trim() || i.link.trim());

/** Values for editing an existing order */
export interface OrderFormEdit {
  requestId: string;
  name:      string;
  budgetCategory: string;
  items:     Omit<Item, "key" | "lookup">[];
  /** Arrived items: shown, but can't be changed or removed */
  locked:    { ref: string; name: string; quantity: number }[];
  /** A denied or canceled order being fixed: saving sends it for approval again */
  resubmit?: boolean;
  /** Everything has arrived: items can be fixed, not added */
  complete?: boolean;
}

export function OrderForm({ vendors, edit, draft, unusedCategories = [], toolGroups = [] }: {
  /** Budget categories the team marked "Not used" — not offered (unless already chosen) */
  unusedCategories?: string[];
  vendors: string[];
  /** The team's tool groups, retired ones included (offered only when already picked) */
  toolGroups?: GroupOption[];
  edit?:   OrderFormEdit;
  /** A saved draft to carry on with (new orders only) */
  draft?:  { id: string; name: string; budgetCategory: string | null; items: DraftItem[] };
}) {
  const router = useRouter();
  const [name, setName]   = useState(edit?.name ?? draft?.name ?? "");
  // The order's budget category — required; items can override it
  const [category, setCategory] = useState(edit?.budgetCategory ?? draft?.budgetCategory ?? "");
  const [items, setItems] = useState<Item[]>(() => {
    const start = edit?.items ?? draft?.items;
    // Saved items keep their looked-up details, so don't look them up again on blur
    // A tool group that's gone since (merged away) falls back to the group named after the item
    const groupIds = new Set(toolGroups.map((g) => g.id));
    return start?.length ? start.map((i) => ({
      ...i, budgetCategory: i.budgetCategory ?? "", destination: i.destination || "NONE",
      toolGroupId: i.toolGroupId && groupIds.has(i.toolGroupId) ? i.toolGroupId : "",
      key: nextKey++, lookup: i.link ? "done" as const : "idle" as const,
    })) : [blankItem()];
  });
  const [draftId, setDraftId]   = useState(draft?.id ?? null);
  const [savingDraft, setSaving] = useState(false);
  // Splitting items off into a draft of their own: which are picked, and what the new one is called
  const [splitting, setSplitting] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [splitName, setSplitName] = useState("");
  const [splitPending, setSplitPending] = useState(false);
  const [splitDone, setSplitDone] = useState<{ id: string; name: string; count: number } | null>(null);
  // A link that sells several products waits here for the person to pick
  const [picker, setPicker] = useState<{ itemKey: number; vendorName: string | null; choices: ProductChoice[] } | null>(null);
  const locked = edit?.locked ?? [];
  const [error, setError] = useState<string | null>(null);
  const [pending, start]  = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  /** Items from a CSV file (the app's own export, or a spreadsheet with a header row) */
  async function importCsv(file: File) {
    setError(null);
    if (file.size > 1_000_000) { setError("That file is too big — keep it under 1 MB."); return; }
    const res = parseOrderCsv(await file.text());
    if (res.error) { setError(res.error); return; }
    const imported = res.items.map((i) => ({ ...blankItem(), ...i, lookup: "idle" as Item["lookup"] }));
    // Replace the empty starter item; otherwise add to what's there
    setItems((list) => [...list.filter((i) => i.name.trim() || i.link.trim()), ...imported]);
    const withLinks = imported.filter((i) => i.link).slice(0, 60);
    toast.success(`Imported ${imported.length} item${imported.length === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} row${res.skipped === 1 ? "" : "s"} without a name skipped)` : ""}${withLinks.length ? " — filling in details from the links" : " — check them before submitting"}`);
    // Fill each line from its link, three at a time — only blanks are filled, so the file's own values stay
    const queue = [...withLinks];
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await fillFromLink(next, next.link, { batch: true }).catch(() => {});
    }));
  }

  const hasContent = !!name.trim() || items.some((i) => i.name.trim() || i.link.trim());
  function cancelNew() {
    if (hasContent && !confirm(draftId ? "Leave this order? Changes since the draft was saved are lost." : "Discard this order? Save it as a draft to finish later.")) return;
    router.push("/procurement");
  }

  const update = (key: number, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function fillFromLink(item: Item, link = item.link, opts: { batch?: boolean } = {}) {
    const url = extractUrl(link);
    if (!url) return;
    if (url !== item.link) update(item.key, { link: url });
    update(item.key, { lookup: "loading" });
    const res = await lookupProductAction(url);
    if (!res.success) { update(item.key, { lookup: "failed", lookupProblem: null }); return; }
    const p = res.product;
    if (p.choices?.length) {
      // Several products on that page: in a batch (CSV import) leave it for the person to fill
      if (opts.batch) { update(item.key, { lookup: "done", vendorName: item.vendorName || p.vendorName || "" }); return; }
      update(item.key, { lookup: "done", vendorName: item.vendorName || p.vendorName || "" });
      setPicker({ itemKey: item.key, vendorName: p.vendorName, choices: p.choices });
      return;
    }
    // Only fill fields the person hasn't typed in themselves
    setItems((list) => list.map((i) => i.key !== item.key ? i : {
      ...i,
      lookup:     p.name ? "done" : "failed",
      lookupProblem: p.name ? null : p.problem ?? null,
      vendorName: i.vendorName || p.vendorName || "",
      name:       i.name || p.name || "",
      partNumber: i.partNumber || p.partNumber || "",
      unitCost:   i.unitCost || (p.unitCost != null ? p.unitCost.toFixed(2) : ""),
    }));
  }

  /** Picked products: the first fills the item the link was pasted into, the rest follow it */
  function addPicked(picked: ProductChoice[]) {
    if (!picker) return;
    const target = items.find((i) => i.key === picker.itemKey);
    if (!target) { setPicker(null); return; }
    const filled: Item[] = picked.map((c, idx) => ({
      ...(idx === 0 ? target : blankItem({ subTeam: target.subTeam })),
      importance: target.importance,
      budgetCategory: target.budgetCategory,
      destination: target.destination,
      toolGroupId: target.toolGroupId,
      reasoning:  target.reasoning,
      link:       c.url,
      vendorName: target.vendorName || picker.vendorName || "",
      name:       c.label,
      partNumber: c.partNumber ?? "",
      unitCost:   c.unitCost != null ? c.unitCost.toFixed(2) : "",
      lookup:     "done",
    }));
    setItems((list) => list.flatMap((i) => (i.key === picker.itemKey ? filled : [i])));
    setPicker(null);
    // Prices that weren't on the parts page come from each product's own page
    for (const i of filled) if (!i.unitCost) fillFromLink(i, i.link);
  }

  async function saveDraft() {
    setError(null);
    setSaving(true);
    const res = await saveOrderDraftAction({
      draftId,
      name,
      budgetCategory: category || null,
      items: items.map(toDraftItem),
    });
    setSaving(false);
    if (!res.success) { setError(res.error); return; }
    setDraftId(res.draftId);
    // Keep the draft in the address so a refresh (or a bookmark) brings it back
    router.replace(`/procurement/requests/new?draft=${res.draftId}`, { scroll: false });
    toast.success("Draft saved — find it under Orders → Drafts");
  }

  function startSplit() {
    setSplitDone(null);
    setPicked(new Set());
    setSplitName(name.trim() ? `${name.trim()} (part 2)` : "");
    setSplitting(true);
  }
  function togglePicked(key: number) {
    setPicked((p) => { const n = new Set(p); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  }

  /** Move the picked items to a new draft; this one keeps the rest (and is saved) */
  async function splitOff() {
    setError(null);
    const moved = items.filter((i) => picked.has(i.key));
    const kept  = items.filter((i) => !picked.has(i.key));
    if (!moved.some(hasItemContent)) { setError("Pick the items to split off."); return; }
    if (!kept.some(hasItemContent)) { setError("Leave at least one item on this order — or just rename it."); return; }
    setSplitPending(true);
    const res = await splitOrderDraftAction({
      draftId, name, budgetCategory: category || null,
      items: kept.map(toDraftItem), moved: moved.map(toDraftItem), newName: splitName,
    });
    setSplitPending(false);
    if (!res.success) { setError(res.error); return; }
    setItems(kept);
    setDraftId(res.draftId);
    setSplitting(false);
    setPicked(new Set());
    setSplitDone({ id: res.newDraftId, name: res.newName, count: moved.length });
    router.replace(`/procurement/requests/new?draft=${res.draftId}`, { scroll: false });
    toast.success(`Moved ${moved.length} item${moved.length === 1 ? "" : "s"} to “${res.newName}”`);
  }

  const total = items.reduce((s, i) => s + (Number(i.unitCost) || 0) * (Number(i.quantity) || 0), 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!category) { setError("Choose a budget category for the order."); return; }
    const payload = {
      name,
      budgetCategory: category,
      items: items.map((i) => ({
        id:         i.id,
        name:       i.name,
        vendorName: i.vendorName || undefined,
        partNumber: i.partNumber || undefined,
        link:       i.link || undefined,
        unitCost:   i.unitCost === "" ? null : Number(i.unitCost),
        quantity:   Number(i.quantity),
        subTeam:    i.subTeam || null,
        importance: i.importance,
        reasoning:  i.reasoning || undefined,
        notes:      i.notes || undefined,
        budgetCategory: i.budgetCategory || null,
        destination: i.destination || "NONE",
        toolGroupId: i.destination === "TOOLS" && i.toolGroupId ? i.toolGroupId : null,
      })),
    };
    start(async () => {
      if (edit) {
        const res = await editOrderAction({ ...payload, requestId: edit.requestId, resubmit: edit.resubmit });
        if (!res.success) { setError(res.error); return; }
        toast.success(edit.resubmit ? "Order resubmitted" : "Order saved");
        router.push(`/procurement/requests/${edit.requestId}`);
        return;
      }
      const res = await createOrderAction({ ...payload, draftId });
      if (!res.success) { setError(res.error); return; }
      router.push(`/procurement/requests/${res.requestId}`);
    });
  }

  // Enter in a box moves on to the next item's Link (adding an item after the last one)
  // instead of submitting the order
  const linkBox = (key: number) => document.querySelector<HTMLInputElement>(`input[data-link-for="${key}"]`);
  // A just-added item gets focus once it has rendered
  const focusAdded = useRef<number | null>(null);
  useEffect(() => {
    if (focusAdded.current === null) return;
    linkBox(focusAdded.current)?.focus();
    focusAdded.current = null;
  }, [items]);

  function onEnter(e: React.KeyboardEvent<HTMLFormElement>) {
    const el = e.target as HTMLElement;
    if (e.key !== "Enter" || e.nativeEvent.isComposing || el.tagName !== "INPUT") return;
    const type = (el as HTMLInputElement).type;
    if (type === "submit" || type === "button" || type === "checkbox" || type === "radio") return;
    e.preventDefault();
    const inItem = el.closest<HTMLElement>("[data-item-key]")?.dataset.itemKey;
    const at = inItem ? items.findIndex((i) => String(i.key) === inItem) : -1;
    const next = items[at + 1];
    if (next) { linkBox(next.key)?.focus(); return; }
    // Still on an empty last item: stay there rather than piling up blank ones
    const last = items[items.length - 1];
    if (last && !last.link.trim() && !last.name.trim()) { linkBox(last.key)?.focus(); return; }
    const added = blankItem({ subTeam: items[items.length - 1]?.subTeam, destination: items[items.length - 1]?.destination });
    focusAdded.current = added.key;
    setItems((list) => [...list, added]);
  }

  return (
    <form onSubmit={submit} onKeyDown={onEnter} className="space-y-5" autoComplete="off">
      {picker && (
        <ProductPicker open vendorName={picker.vendorName} choices={picker.choices}
          onCancel={() => setPicker(null)} onPick={addPicked} />
      )}
      {error && <div className="text-sm text-(--color-danger) bg-(--color-danger)/10 rounded px-3 py-2">{error}</div>}

      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-(--color-text-primary)">Order name <span className="text-(--color-danger)">*</span></span>
        <input className={inputCls} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Intake prototype parts" />
      </label>

      <label className="block space-y-1.5">
        <span className="block text-sm font-medium text-(--color-text-primary)">Budget category <span className="text-(--color-danger)">*</span></span>
        <select className={inputCls} required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Choose what this order is for…</option>
          {ORDER_BUDGET_OPTIONS.filter((o) => o.value === category || !unusedCategories.includes(o.value)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span className="block text-small text-(--color-text-secondary)">Where the spend shows on the budget. Items can be charged somewhere else below.</span>
      </label>

      {locked.length > 0 && (
        <div className="card space-y-2">
          <p className="text-sm font-medium text-(--color-text-primary)">Arrived — can&apos;t be changed</p>
          <ul className="text-small text-(--color-text-secondary) space-y-1">
            {locked.map((l) => (
              <li key={l.ref}><span className="font-mono text-xs mr-2">{l.ref}</span>{l.name} × {l.quantity}</li>
            ))}
          </ul>
        </div>
      )}

      {!edit && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-(--color-border) px-4 py-3">
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importCsv(f); }} />
          <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden /> Import CSV
          </Button>
          <p className="min-w-0 flex-1 text-small text-(--color-text-secondary)">
            Items from a spreadsheet — an order&apos;s <b>Export CSV</b>, or any file with a header row (Item, Vendor, Link, Price, Qty, Notes…).
          </p>
        </div>
      )}

      <datalist id="vendor-names">{vendors.map((v) => <option key={v} value={v} />)}</datalist>

      {splitDone && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--color-success)/30 bg-(--color-success)/10 px-4 py-3 text-sm text-(--color-text-primary)">
          <span>Moved {splitDone.count} item{splitDone.count === 1 ? "" : "s"} to the draft <b>{splitDone.name}</b>. This order is saved with the rest.</span>
          <Link href={`/procurement/requests/new?draft=${splitDone.id}`} className="font-medium text-(--color-secondary) hover:underline">Open it →</Link>
        </div>
      )}

      {/* Split some items off into an order of their own (new orders and drafts) */}
      {!edit && items.filter(hasItemContent).length > 1 && !splitting && (
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="outline" onClick={startSplit}>
            <Scissors className="h-4 w-4" aria-hidden /> Split off items
          </Button>
        </div>
      )}
      {splitting && (
        <p className="rounded-lg border border-(--color-secondary)/30 bg-(--color-secondary)/10 px-4 py-3 text-sm text-(--color-text-primary)">
          <b>Pick the items to move to a new order.</b> They become a draft of their own — name it below; this order keeps the rest.
        </p>
      )}

      {items.map((item, idx) => (
        <fieldset key={item.key} data-item-key={item.key} className={cn("card space-y-3", splitting && picked.has(item.key) && "ring-2 ring-(--color-secondary)")}>
          <div className="flex items-center justify-between gap-3">
            <legend className="flex items-center gap-2.5 text-h3 text-(--color-text-primary)">
              {splitting && (
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-(--color-secondary) cursor-pointer" checked={picked.has(item.key)}
                  onChange={() => togglePicked(item.key)} aria-label={`Split off ${item.name || `item ${idx + 1}`}`} />
              )}
              <span>
              {item.ref ? <><span className="font-mono text-sm text-(--color-text-secondary) mr-2">{item.ref}</span>{item.name || `Item ${idx + 1}`}</> : `${edit ? "New item" : "Item"} ${idx + 1}`}
              {isPaid(item) && <span className="ml-2 align-middle badge badge-info">{item.status === "ARRIVED" ? "Arrived" : "Ordered"}</span>}
              </span>
            </legend>
            {(items.length > 1 || locked.length > 0) && !isPaid(item) && !splitting && (
              <Button type="button" variant="dangerOutline" size="sm"
                onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}>
                Remove
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-(--color-text-primary)">Link</span>
            <div className="flex gap-2">
              <input
                className={inputCls}
                type="text"
                inputMode="url"
                // Not contact details — keeps iOS from offering "AutoFill Contact"
                name="product-link"
                data-link-for={item.key}
                enterKeyHint="next"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Paste a product link to fill in the details"
                value={item.link}
                onChange={(e) => update(item.key, { link: e.target.value, lookup: "idle" })}
                onPaste={(e) => {
                  const url = extractUrl(e.clipboardData.getData("text"));
                  if (!url) return;
                  // Keep just the link, not the product name shared with it
                  e.preventDefault();
                  update(item.key, { link: url, lookup: "idle" });
                  setTimeout(() => fillFromLink({ ...item, link: url }, url), 0);
                }}
                onBlur={() => { if (item.lookup === "idle") fillFromLink(item); }}
              />
              <Button type="button" size="sm" variant="outline" disabled={!item.link || item.lookup === "loading"}
                onClick={() => fillFromLink(item)}>
                {item.lookup === "loading" ? "Looking…" : "Fill"}
              </Button>
            </div>
            {item.lookup === "failed" && (
              <p className="text-small text-(--color-text-secondary)">
                Couldn&apos;t read that page. {item.lookupProblem ?? "Some stores block it, or ask the app to slow down for a minute (then try Fill again). You can also fill in the details below."}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Labeled label="Item name" required>
              <input className={inputCls} required value={item.name} onChange={(e) => update(item.key, { name: e.target.value })} />
            </Labeled>
            <Labeled label="Vendor">
              <input className={inputCls} list="vendor-names" value={item.vendorName} onChange={(e) => update(item.key, { vendorName: e.target.value })} />
            </Labeled>
            <Labeled label="Vendor part number">
              <input className={inputCls} value={item.partNumber} onChange={(e) => update(item.key, { partNumber: e.target.value })} />
            </Labeled>
            <div className="grid grid-cols-2 gap-3">
              <Labeled label="Unit cost ($)">
                <input className={`${inputCls} disabled:opacity-60`} type="number" min="0" step="0.01" value={item.unitCost} disabled={isPaid(item)} onChange={(e) => update(item.key, { unitCost: e.target.value })} />
              </Labeled>
              <Labeled label="Quantity" required>
                <input className={`${inputCls} disabled:opacity-60`} type="number" min="1" step="any" required value={item.quantity} disabled={isPaid(item)} onChange={(e) => update(item.key, { quantity: e.target.value })} />
              </Labeled>
              {isPaid(item) && (
                <p className="col-span-2 -mt-1 text-small text-(--color-text-secondary)">
                  {item.status === "ARRIVED" ? "Arrived" : "Already ordered"} — the price and quantity are locked. A Buyer can set the item back to To order to change them.
                </p>
              )}
            </div>
            <Labeled label="Sub-team">
              <select className={inputCls} value={item.subTeam} onChange={(e) => update(item.key, { subTeam: e.target.value })}>
                <option value="">—</option>
                {SUBTEAM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Labeled>
            <Labeled label="Importance">
              <select className={inputCls} value={item.importance} onChange={(e) => update(item.key, { importance: e.target.value })}>
                {IMPORTANCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Labeled>
            <Labeled label="Budget category">
              <select className={inputCls} value={item.budgetCategory} onChange={(e) => update(item.key, { budgetCategory: e.target.value })}>
                <option value="">Same as order{category ? ` (${BUDGET_CATEGORY_LABELS[category as keyof typeof BUDGET_CATEGORY_LABELS]})` : ""}</option>
                {ORDER_BUDGET_OPTIONS.filter((o) => o.value !== category && (o.value === item.budgetCategory || !unusedCategories.includes(o.value))).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Labeled>
            <Labeled label="When it arrives">
              <select className={`${inputCls} disabled:opacity-60`} value={item.destination} disabled={item.status === "ARRIVED"}
                onChange={(e) => update(item.key, { destination: e.target.value })}>
                {DESTINATION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.value === "NONE" ? o.label : `Add to ${o.label.toLowerCase()}`}</option>)}
              </select>
              <span className="block text-small text-(--color-text-secondary)">
                {item.destination === "TOOLS" ? "Each one becomes a tool with its own tag."
                  : item.destination === "INVENTORY" ? "Added to inventory stock."
                  : "Not added to inventory or tools — consumables, services, shirts…"}
              </span>
            </Labeled>
            {item.destination === "TOOLS" && (
              <ToolGroupSelect item={item} groups={toolGroups} onChange={(toolGroupId) => update(item.key, { toolGroupId })} />
            )}
          </div>
          <Labeled label="Reasoning">
            <textarea className={cn(inputCls, "min-h-16")} rows={2} value={item.reasoning}
              onChange={(e) => update(item.key, { reasoning: e.target.value })} placeholder="Why is this needed?" />
          </Labeled>
          <Labeled label="Notes">
            <input className={inputCls} value={item.notes} onChange={(e) => update(item.key, { notes: e.target.value })}
              placeholder="Variant, color, anything the Buyer should know" />
          </Labeled>
        </fieldset>
      ))}

      {!edit?.complete && (
        <button type="button"
          onClick={() => setItems((list) => [...list, blankItem({ subTeam: list[list.length - 1]?.subTeam, destination: list[list.length - 1]?.destination })])}
          className="w-full rounded-lg border-2 border-dashed border-(--color-border) py-3 text-sm font-medium text-(--color-text-secondary) hover:border-(--color-primary) hover:text-(--color-primary) transition-colors">
          + Add another item
        </button>
      )}

      {splitting ? (
      <div className="sticky-above-tabs z-10 space-y-2 rounded-lg bg-(--color-surface) border border-(--color-secondary)/50 p-3 shadow-lg">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-(--color-text-primary) shrink-0"><b>{picked.size}</b> picked</p>
          <input className={cn(inputCls, "min-w-0 flex-1 basis-48")} maxLength={120} value={splitName} onChange={(e) => setSplitName(e.target.value)}
            placeholder="Name for the new order" aria-label="Name for the new order" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => { setSplitting(false); setPicked(new Set()); setError(null); }}>Cancel</Button>
          <Button type="button" onClick={splitOff} isLoading={splitPending} disabled={picked.size === 0}>
            Move {picked.size || ""} to new draft
          </Button>
        </div>
      </div>
      ) : (
      <div className="sticky-above-tabs z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-(--color-surface) border border-(--color-border) p-3 shadow-lg">
        <p className="text-sm text-(--color-text-primary)">
          {items.length} item{items.length === 1 ? "" : "s"} · <b>{formatCurrency(total)}</b>
          {locked.length > 0 && <span className="text-(--color-text-secondary)"> + {locked.length} arrived</span>}
        </p>
        <div className="flex gap-2">
          {edit && (
            <Button type="button" variant="outline" onClick={() => router.push(`/procurement/requests/${edit.requestId}`)}>Cancel</Button>
          )}
          {!edit && (
            <Button type="button" variant="danger" onClick={cancelNew}>Cancel</Button>
          )}
          {!edit && (
            <Button type="button" variant="outline" onClick={saveDraft} isLoading={savingDraft}>Save draft</Button>
          )}
          <Button type="submit" isLoading={pending}>{edit ? (edit.resubmit ? "Resubmit order" : "Save changes") : "Submit order"}</Button>
        </div>
      </div>
      )}
    </form>
  );
}

/**
 * Tools items: which tool group the new tools join. Blank: the group with the item's name (ignoring
 * case and spacing), or a new one in Other named after the item.
 */
function ToolGroupSelect({ item, groups, onChange }: { item: Item; groups: GroupOption[]; onChange: (toolGroupId: string) => void }) {
  // Retired groups only when already picked (arrived tools went there, or it was picked before)
  const offered = groups.filter((g) => !g.archived || g.id === item.toolGroupId);
  const picked = groups.find((g) => g.id === item.toolGroupId);
  const name = item.name.trim();
  const sameName = name ? groups.find((g) => toolGroupKey(g.name) === toolGroupKey(name)) : undefined;
  // Arrived before items remembered their group: nothing to show or change
  if (item.status === "ARRIVED" && !picked) return null;
  return (
    <Labeled label="Tool group">
      <select className={`${inputCls} disabled:opacity-60`} value={item.toolGroupId} disabled={item.status === "ARRIVED"}
        onChange={(e) => onChange(e.target.value)}>
        <option value="">{sameName ? `${sameName.name} (same name)` : "A new tool group named after this item"}</option>
        {toolGroupFolders(offered).map((f) => (
          <optgroup key={f.label} label={f.label}>
            {f.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}{g.subcategoryName ? ` — ${g.subcategoryName}` : ""} ({g.archived ? "all retired" : unitCount(g.units)})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span className="block text-small text-(--color-text-secondary)">
        {item.status === "ARRIVED" && picked
          ? <>Its tools went into {picked.name}.</>
          : picked
          ? <>The new tools join {picked.name} in {toolTypeLabel(picked.toolType)}.</>
          : sameName
            ? <>Joins the existing {sameName.name} group — it has the same name as this item.</>
            : <>A new group in Other{name ? <> called “{name}”</> : ""}. Sort it into a folder from Tools once it arrives.</>}
      </span>
    </Labeled>
  );
}

function Labeled({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-(--color-text-primary)">
        {label}{required && <span className="ml-1 text-(--color-danger)">*</span>}
      </span>
      {children}
    </label>
  );
}
