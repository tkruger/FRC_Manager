"use client";

// Pack list lines in one place (a drawer, a tote, or the loose items): what each asks for, and for
// tool managers ↑/↓, Edit, Move and Remove.

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { deletePackItemAction, movePackItemAction, movePackItemToAction, updatePackItemAction } from "@/app/actions/packing";
import { categoryLabel } from "@/lib/inventory/categories";
import { SubcategorySelect } from "./AddToContainer";
import type { MoveTarget, PackLineView, PartBoxItem, PickerSubcategory } from "./types";

const errorText = "text-small text-(--color-danger)";
const selectClass = "flex h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";

export interface PackLineListProps {
  /** The lines in one place, in order (from loadPackLines) */
  lines: PackLineView[];
  /** Tool managers: ↑/↓, Edit, Move, Remove */
  canEdit: boolean;
  /** Where a line can move to (from loadMoveTargets) */
  moveTargets: MoveTarget[];
  /** For editing a part box (PickerData.subcategories) */
  subcategories: PickerSubcategory[];
  /** What part boxes' sub-categories hold, by sub-category id (from loadPartBoxItems) */
  partBoxItems: Record<string, PartBoxItem[]>;
  /** Shown when there are no lines (nothing when left out) */
  emptyText?: React.ReactNode;
}

/** A list of pack list lines */
export function PackLineList({ lines, canEdit, moveTargets, subcategories, partBoxItems, emptyText }: PackLineListProps) {
  if (!lines.length) return emptyText ? <p className="text-small text-(--color-text-secondary)">{emptyText}</p> : null;
  return (
    <ul className="divide-y divide-(--color-border)">
      {lines.map((l, i) => (
        <PackLineRow key={l.id} line={l} first={i === 0} last={i === lines.length - 1} canEdit={canEdit}
          moveTargets={moveTargets} subcategories={subcategories} items={l.subcategoryId ? partBoxItems[l.subcategoryId] ?? [] : []} />
      ))}
    </ul>
  );
}

function PackLineRow({ line, first, last, canEdit, moveTargets, subcategories, items }: {
  line: PackLineView;
  first: boolean;
  last: boolean;
  canEdit: boolean;
  moveTargets: MoveTarget[];
  subcategories: PickerSubcategory[];
  items: PartBoxItem[];
}) {
  const router = useRouter();
  const [panel, setPanel] = useState<"edit" | "move" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run(p: () => Promise<{ success: boolean; error?: string }>, done?: string) {
    setError(null);
    start(async () => {
      const res = await p();
      if (!res.success) { setError(res.error ?? "Something went wrong. Try again."); return; }
      setPanel(null);
      if (done) toast.success(done);
      router.refresh();
    });
  }

  const g = line.group;
  const t = line.tool;
  const title = line.kind === "TOOL_GROUP" && g
    ? <Link href={`/tools/groups/${g.id}`} className="hover:text-(--color-primary) hover:underline">{g.name}</Link>
    : line.kind === "TOOL" && t
      ? <Link href={`/tools/${t.id}`} className="hover:text-(--color-primary) hover:underline">{line.title}</Link>
      : line.title;

  return (
    <li className="py-2.5" aria-busy={pending}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-[12rem] flex-1">
          <p className="text-sm font-medium text-(--color-text-primary) break-words">
            {line.kind !== "TOOL" && line.quantity > 1 && <span className="text-(--color-text-secondary)">{line.quantity} × </span>}
            {title}
          </p>
          <p className="text-small text-(--color-text-secondary) break-words">
            {line.kind === "TOOL_GROUP" && (g ? `Any ${line.quantity === 1 ? "one" : line.quantity} of this tool group` : "Its tool group is gone")}
            {line.kind === "TOOL" && "This exact tool"}
            {line.kind === "PART_BOX" && "Part box"}
            {line.kind === "OTHER" && "Ticked off by hand"}
            {g?.archived && <span className="text-(--color-warning)"> · every tool in it is retired</span>}
            {g && !g.archived && g.units < line.quantity && <span className="text-(--color-warning)"> · the team only has {g.units}</span>}
            {t?.retired && <span className="text-(--color-warning)"> · retired</span>}
            {line.notes ? ` · ${line.notes}` : ""}
          </p>
          {line.kind === "PART_BOX" && line.subcategory && (
            <>
              <p className="text-small text-(--color-text-secondary)">
                Usually holds: {categoryLabel(line.subcategory.category)} › {line.subcategory.name}
              </p>
              <details className="mt-1">
                <summary className="cursor-pointer text-small font-medium text-(--color-secondary)">What&apos;s usually in it</summary>
                {items.length ? (
                  <ul className="mt-1 space-y-0.5 border-l-2 border-(--color-border) pl-3">
                    {items.map((it) => (
                      <li key={it.id} className="flex flex-wrap justify-between gap-x-3 text-small">
                        <Link href={`/inventory/${it.id}`} className="text-(--color-text-primary) hover:text-(--color-primary) hover:underline break-words">{it.name}</Link>
                        <span className="text-(--color-text-secondary) tabular-nums">{it.stock}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-small text-(--color-text-secondary)">Nothing in that sub-category in this season&apos;s inventory.</p>
                )}
              </details>
            </>
          )}
        </div>
        {canEdit && panel === null && (
          <div className="flex flex-wrap items-center gap-1">
            <Button size="icon" variant="ghost" aria-label={`Move ${line.title} up`} disabled={first || pending}
              onClick={() => run(() => movePackItemAction(line.id, "up"))}><ArrowUp className="h-4 w-4" aria-hidden /></Button>
            <Button size="icon" variant="ghost" aria-label={`Move ${line.title} down`} disabled={last || pending}
              onClick={() => run(() => movePackItemAction(line.id, "down"))}><ArrowDown className="h-4 w-4" aria-hidden /></Button>
            {!(line.kind === "TOOL_GROUP" && !g) && (
              <Button size="sm" variant="outline" onClick={() => { setError(null); setPanel("edit"); }} disabled={pending}>Edit</Button>
            )}
            <Button size="sm" variant="outline" onClick={() => { setError(null); setPanel("move"); }} disabled={pending}>Move</Button>
            <Button size="sm" variant="dangerOutline" disabled={pending}
              onClick={() => { if (confirm(`Take ${line.title} off the pack list?`)) run(() => deletePackItemAction(line.id), `Removed ${line.title}.`); }}>
              Remove
            </Button>
          </div>
        )}
      </div>
      {panel === "edit" && (
        <LineEditForm line={line} subcategories={subcategories} pending={pending} onCancel={() => setPanel(null)}
          onSave={(input) => run(() => updatePackItemAction(line.id, input), "Saved.")} />
      )}
      {panel === "move" && (
        <MoveForm line={line} targets={moveTargets} pending={pending} onCancel={() => setPanel(null)}
          onMove={(to, name) => run(() => movePackItemToAction(line.id, to), `Moved to ${name}.`)} />
      )}
      {error && <p role="alert" className={`mt-1 ${errorText}`}>{error}</p>}
    </li>
  );
}

type LineInput = Parameters<typeof updatePackItemAction>[1];

function LineEditForm({ line, subcategories, pending, onSave, onCancel }: {
  line: PackLineView;
  subcategories: PickerSubcategory[];
  pending: boolean;
  onSave: (input: LineInput) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [label, setLabel] = useState(line.label ?? "");
  const [quantity, setQuantity] = useState(String(line.quantity));
  const [notes, setNotes] = useState(line.notes ?? "");
  const [subcategoryId, setSubcategoryId] = useState(line.subcategoryId ?? "");
  const named = line.kind === "PART_BOX" || line.kind === "OTHER";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      kind: line.kind, toolGroupId: line.toolGroupId, toolId: line.toolId, locationId: line.locationId,
      label: named ? label : null, quantity: Number(quantity) || 1, notes,
      subcategoryId: line.kind === "PART_BOX" ? subcategoryId || null : null,
    });
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-3 rounded-md bg-(--color-surface-overlay) p-3">
      {named && (
        <Field id={`${id}-label`} label="Name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} required autoFocus />
      )}
      {line.kind !== "TOOL" && (
        <Field id={`${id}-qty`} label="How many" type="number" inputMode="numeric" min={1} max={99} value={quantity}
          onChange={(e) => setQuantity(e.target.value)} className="max-w-32" autoFocus={!named} />
      )}
      <Field id={`${id}-notes`} label={line.kind === "PART_BOX" ? "What's in it (optional)" : "Notes (optional)"} value={notes}
        onChange={(e) => setNotes(e.target.value)} maxLength={300} autoFocus={line.kind === "TOOL"} />
      {line.kind === "PART_BOX" && <SubcategorySelect id={`${id}-sub`} subcategories={subcategories} value={subcategoryId} onChange={setSubcategoryId} />}
      <div className="flex gap-2">
        <Button type="submit" size="sm" isLoading={pending} disabled={named && !label.trim()}>Save</Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}

function MoveForm({ line, targets, pending, onMove, onCancel }: {
  line: PackLineView;
  targets: MoveTarget[];
  pending: boolean;
  onMove: (locationId: string | null, name: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const LOOSE = "__loose";
  const options = [
    ...(line.locationId ? [{ id: LOOSE, path: "Loose items (no container)", travels: true, isChild: false }] : []),
    ...targets.filter((t) => t.id !== line.locationId),
  ];
  const [to, setTo] = useState(options[0]?.id ?? "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!to) return;
    const target = options.find((o) => o.id === to);
    onMove(to === LOOSE ? null : to, to === LOOSE ? "the loose items" : target?.path ?? "there");
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-3 rounded-md bg-(--color-surface-overlay) p-3">
      <div className="flex flex-col">
        <label htmlFor={`${id}-to`} className="mb-1.5 block text-sm font-medium text-(--color-text-primary)">Move {line.title} to</label>
        {options.length ? (
          <select id={`${id}-to`} className={selectClass} value={to} onChange={(e) => setTo(e.target.value)} autoFocus>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.isChild ? "   " : ""}{o.path}{o.travels ? "" : " (doesn't travel)"}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-small text-(--color-text-secondary)">There&apos;s nowhere else to move it yet.</p>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" isLoading={pending} disabled={!to}>Move</Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}
