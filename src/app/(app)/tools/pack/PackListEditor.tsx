"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { addPackItemAction, updatePackItemAction, deletePackItemAction, movePackItemAction, type PackItemInput } from "@/app/actions/packing";
import { TOOL_TYPE_OPTIONS, unitCount } from "@/lib/tools/folders";
import type { GroupOption } from "../tool-helpers";

/** A master list line: a tool group (packed by scanning any of its tools) or a hand-ticked item */
interface Item {
  id: string;
  group: { id: string; name: string; archived: boolean; units: number } | null;
  label: string | null;
  quantity: number;
  notes: string | null;
}

const input = "w-full rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-3 h-11 text-sm focus:outline-none focus:ring-2 focus:ring-(--color-primary)/40 focus:border-(--color-primary)";

const itemTitle = (it: Item) => it.group?.name ?? it.label ?? "Item";

/** The team's tool groups by folder, for the picker. A line's own group stays listed even when
 *  every tool in it is retired, so editing the line doesn't lose it. */
function GroupSelect({ id, groups, current, value, onChange }: {
  id: string;
  groups: GroupOption[];
  current: Item["group"];
  value: string;
  onChange: (id: string) => void;
}) {
  const retired = current && !groups.some((g) => g.id === current.id) ? current : null;
  const option = (g: GroupOption) => (
    <option key={g.id} value={g.id}>
      {g.name}{g.subcategoryName ? ` — ${g.subcategoryName}` : ""} ({g.units ? unitCount(g.units) : "no tools yet"})
    </option>
  );
  return (
    <select id={id} className={input} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Tool group">
      <option value="">Pick a tool group…</option>
      {TOOL_TYPE_OPTIONS.map((f) => {
        const list = groups.filter((g) => g.toolType === f.value);
        return list.length ? <optgroup key={f.value} label={f.label}>{list.map(option)}</optgroup> : null;
      })}
      {retired && (
        <optgroup label="All tools retired">
          <option value={retired.id}>{retired.name}</option>
        </optgroup>
      )}
    </select>
  );
}

function ItemForm({ initial, groups, onSave, onCancel, saveLabel }: {
  initial?: Item;
  groups: GroupOption[];
  onSave: (v: PackItemInput) => Promise<boolean>;
  onCancel?: () => void;
  saveLabel: string;
}) {
  const id = useId();
  const [kind, setKind]         = useState<"tool" | "other">(initial ? (initial.group ? "tool" : "other") : groups.length ? "tool" : "other");
  const [groupId, setGroupId]   = useState(initial?.group?.id ?? "");
  const [label, setLabel]       = useState(initial?.label ?? "");
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
  const [notes, setNotes]       = useState(initial?.notes ?? "");
  const [isPending, start]      = useTransition();

  const hasGroups = groups.length > 0 || !!initial?.group;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const ok = await onSave({ toolGroupId: kind === "tool" ? groupId : null, label: kind === "other" ? label : null, quantity: Number(quantity), notes });
      if (ok && !initial) { setGroupId(""); setLabel(""); setQuantity("1"); setNotes(""); }
    });
  }

  const ready = kind === "tool" ? !!groupId : !!label.trim();

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="flex gap-1 rounded-md bg-(--color-surface-overlay) p-1 w-fit" role="radiogroup" aria-label="Kind of item">
        {(["tool", "other"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${kind === k ? "bg-(--color-surface) text-(--color-text-primary) shadow-sm" : "text-(--color-text-secondary)"}`}>
            {k === "tool" ? "Tool group" : "Other item"}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem]">
        {kind === "tool" ? (
          hasGroups ? (
            <GroupSelect id={`${id}-group`} groups={groups} current={initial?.group ?? null} value={groupId} onChange={setGroupId} />
          ) : (
            <p className="text-small text-(--color-text-secondary) self-center">
              No tools yet — <Link href="/tools/new" className="text-(--color-secondary) hover:underline">add tools</Link> first, or use Other item.
            </p>
          )
        ) : (
          <input className={input} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Battery cart, Spare bumpers" maxLength={120} aria-label="Item" />
        )}
        <input className={input} type="number" inputMode="numeric" min={1} max={99} value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label="How many" />
      </div>
      <input className={input} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" maxLength={300} aria-label="Notes" />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!ready} isLoading={isPending}>{saveLabel}</Button>
        {onCancel && <Button type="button" size="sm" variant="outline" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

export function PackListEditor({ items, groups, canEdit }: {
  items: Item[];
  /** The team's tool groups in use (from loadGroupOptions) */
  groups: GroupOption[];
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [isPending, start]    = useTransition();

  async function run(p: Promise<{ success: boolean; error?: string }>) {
    setError(null);
    const res = await p;
    if (!res.success) setError(res.error ?? "Something went wrong.");
    return res.success;
  }

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="rounded-md bg-(--color-danger)/10 border border-(--color-danger)/20 px-4 py-3 text-sm text-(--color-danger)">{error}</div>}

      {items.length === 0 ? (
        <div className="card text-center py-8 text-body text-(--color-text-secondary)">
          The pack list is empty.{canEdit ? " Add the tools and other things every competition needs." : ""}
        </div>
      ) : (
        <ul className="card p-0 divide-y divide-(--color-border)" aria-busy={isPending}>
          {items.map((it, i) => {
            const g = it.group;
            return (
              <li key={it.id} className="px-4 py-3">
                {editing === it.id ? (
                  <ItemForm initial={it} groups={groups} saveLabel="Save" onCancel={() => setEditing(null)}
                    onSave={async (v) => { const ok = await run(updatePackItemAction(it.id, v)); if (ok) setEditing(null); return ok; }} />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-(--color-text-primary) break-words">
                        {it.quantity > 1 && <span className="text-(--color-text-secondary)">{it.quantity} × </span>}
                        {g ? <Link href={`/tools/groups/${g.id}`} className="hover:text-(--color-primary) hover:underline">{g.name}</Link> : itemTitle(it)}
                      </p>
                      <p className="text-small text-(--color-text-secondary)">
                        {g ? "Tool group — scan any of its tools to pack" : "Tick off by hand"}
                        {g && g.archived && <span className="text-(--color-warning)"> · every tool in this group is retired</span>}
                        {g && !g.archived && g.units < it.quantity && <span className="text-(--color-warning)"> · the team only has {g.units}</span>}
                        {it.notes ? ` · ${it.notes}` : ""}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label={`Move ${itemTitle(it)} up`} disabled={i === 0 || isPending} onClick={() => start(async () => { await run(movePackItemAction(it.id, "up")); })}>↑</Button>
                        <Button size="icon" variant="ghost" aria-label={`Move ${itemTitle(it)} down`} disabled={i === items.length - 1 || isPending} onClick={() => start(async () => { await run(movePackItemAction(it.id, "down")); })}>↓</Button>
                        <Button size="sm" variant="outline" onClick={() => setEditing(it.id)}>Edit</Button>
                        <Button size="sm" variant="danger" disabled={isPending}
                          onClick={() => { if (confirm(`Remove ${itemTitle(it)} from the pack list?`)) start(async () => { await run(deletePackItemAction(it.id)); }); }}>
                          Remove
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <div className="card space-y-3">
          <p className="text-h3 text-(--color-text-primary)">Add to the list</p>
          <ItemForm groups={groups} saveLabel="Add" onSave={(v) => run(addPackItemAction(v))} />
        </div>
      )}
    </div>
  );
}
