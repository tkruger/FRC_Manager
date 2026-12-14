"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Folder, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { SUGGESTED_TOOL_SUBCATEGORIES, TOOL_TYPE_OPTIONS, type ToolTypeValue } from "@/lib/tools/folders";
import {
  addSuggestedToolSubcategoriesAction, addToolSubcategoryAction, deleteToolSubcategoryAction, renameToolSubcategoryAction,
} from "@/app/actions/tool-subcategories";

interface Sub { id: string; toolType: string; name: string; groups: number }

type Run = (fn: () => Promise<{ success: boolean; error?: string }>, ok?: () => void) => void;

const inputCls = "min-w-0 flex-1 rounded-md border border-(--color-border) bg-(--color-surface) px-3 py-1.5 text-sm text-(--color-text-primary) placeholder:text-(--color-text-disabled) focus:border-(--color-primary) focus:outline-none";

const groupsText = (n: number) => `${n} tool group${n === 1 ? "" : "s"}`;

/** Each tool folder with its sub-categories: add, rename and remove them (tool managers) */
export function SubcategoryManager({ subcategories }: { subcategories: Sub[] }) {
  return (
    <div className="space-y-4">
      {TOOL_TYPE_OPTIONS.map((f) => (
        <FolderCard key={f.value} toolType={f.value} label={f.label} subs={subcategories.filter((s) => s.toolType === f.value)} />
      ))}
    </div>
  );
}

function FolderCard({ toolType, label, subs }: { toolType: ToolTypeValue; label: string; subs: Sub[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const have = new Set(subs.map((s) => s.name.toLowerCase()));
  const missing = (SUGGESTED_TOOL_SUBCATEGORIES[toolType] ?? []).filter((n) => !have.has(n.toLowerCase()));

  const run: Run = (fn, ok) => start(async () => {
    const res = await fn();
    if (!res.success) { toast.error(res.error ?? "Couldn't save that."); return; }
    ok?.();
    router.refresh();
  });

  return (
    <section className="card space-y-3" aria-labelledby={`folder-${toolType}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`folder-${toolType}`} className="flex items-center gap-2 text-h3 text-(--color-text-primary)">
          <Folder aria-hidden className="h-4 w-4 text-(--color-primary)" />{label}
          <span className="text-small font-normal text-(--color-text-secondary)">{subs.length}</span>
        </h2>
        {missing.length > 0 && (
          <Button type="button" variant="outline" size="sm" disabled={pending} title={missing.join(", ")}
            onClick={() => run(() => addSuggestedToolSubcategoriesAction(toolType))}>
            Add suggested ({missing.length})
          </Button>
        )}
      </div>

      {subs.length > 0 ? (
        <ul className="divide-y divide-(--color-border) rounded-lg border border-(--color-border)">
          {subs.map((s) => <SubRow key={s.id} sub={s} run={run} pending={pending} />)}
        </ul>
      ) : (
        <p className="text-small text-(--color-text-secondary)">No sub-categories — tool groups sit straight in the {label} folder.</p>
      )}

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(() => addToolSubcategoryAction(toolType, name), () => setName("")); }}>
        <input className={inputCls} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={`Add a sub-category of ${label}`} aria-label={`New ${label} sub-category`} />
        <Button type="submit" size="sm" variant="outline" disabled={pending || !name.trim()}><Plus className="h-4 w-4" aria-hidden /> Add</Button>
      </form>
    </section>
  );
}

function SubRow({ sub, run, pending }: { sub: Sub; pending: boolean; run: Run }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(sub.name);
  const save = () => { if (name.trim() === sub.name) { setEditing(false); return; } run(() => renameToolSubcategoryAction(sub.id, name), () => setEditing(false)); };

  return (
    <li className="flex items-center gap-2 px-3 py-2">
      {editing ? (
        <form className="flex flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input className={inputCls} value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} aria-label="Name"
            onKeyDown={(e) => { if (e.key === "Escape") { setName(sub.name); setEditing(false); } }} />
          <button type="submit" disabled={pending} aria-label="Save" className="rounded-md p-1.5 text-(--color-success) hover:bg-(--color-surface-overlay)"><Check className="h-4 w-4" /></button>
          <button type="button" aria-label="Cancel" onClick={() => { setName(sub.name); setEditing(false); }} className="rounded-md p-1.5 text-(--color-text-secondary) hover:bg-(--color-surface-overlay)"><X className="h-4 w-4" /></button>
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1 break-words text-sm text-(--color-text-primary)">{sub.name}</span>
          <span className="shrink-0 text-small text-(--color-text-secondary)">{groupsText(sub.groups)}</span>
          <button type="button" aria-label={`Rename ${sub.name}`} onClick={() => setEditing(true)} className="rounded-md p-1.5 text-(--color-text-secondary) hover:bg-(--color-surface-overlay) hover:text-(--color-text-primary)"><Pencil className="h-4 w-4" /></button>
          <button type="button" aria-label={`Remove ${sub.name}`} disabled={pending}
            onClick={() => {
              const note = sub.groups ? ` Its ${groupsText(sub.groups)} ${sub.groups === 1 ? "stays" : "stay"} in the folder, without a sub-category.` : "";
              if (confirm(`Remove ${sub.name}?${note}`)) run(() => deleteToolSubcategoryAction(sub.id));
            }}
            className="rounded-md p-1.5 text-(--color-danger) hover:bg-(--color-danger)/10"><Trash2 className="h-4 w-4" /></button>
        </>
      )}
    </li>
  );
}
