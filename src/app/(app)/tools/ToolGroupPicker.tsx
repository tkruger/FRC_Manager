"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { MarkdownEditor } from "@/components/markdown/MarkdownEditor";
import { cn } from "@/lib/utils";
import { TOOL_TYPE_OPTIONS, toolGroupKey, toolTypeLabel, unitCount } from "@/lib/tools/folders";
import type { GroupOption, SubcategoryOption } from "./tool-helpers";

// Picking the tool group new tools go in (Add tool), and the group's own settings (Add tool's
// "+ New tool group", the group page's Edit group).

const NAME_HINT = "What the tool is, not which one: Cordless drill, 3/16 in hex key, Digital calipers.";
const FOLDERS = TOOL_TYPE_OPTIONS.map((t) => ({ value: t.value as string, label: t.label }));

/**
 * Folder and (optional) sub-category: the sub-categories offered follow the folder. Sends
 * `toolType` and `subcategoryId` (blank: none).
 */
export function FolderFields({ subcategories, toolType, subcategoryId, requireFolder = false }: {
  subcategories: SubcategoryOption[];
  toolType?: string;
  subcategoryId?: string | null;
  /** A new group: make the person choose a folder (instead of filing it in Other) */
  requireFolder?: boolean;
}) {
  const id = useId();
  const [folder, setFolder] = useState(toolType ?? "");
  const [sub, setSub] = useState(subcategoryId ?? "");
  const options = subcategories.filter((s) => s.toolType === folder).map((s) => ({ value: s.id, label: s.name }));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select id={`${id}-folder`} label="Folder" name="toolType" options={FOLDERS} value={folder} required={requireFolder}
        placeholder={folder ? undefined : "Choose a folder"} onChange={(e) => { setFolder(e.target.value); setSub(""); }} />
      <Select id={`${id}-sub`} label="Sub-category" name="subcategoryId" options={options}
        value={options.some((o) => o.value === sub) ? sub : ""} onChange={(e) => setSub(e.target.value)}
        placeholder={!folder ? "Choose a folder first" : options.length ? "None" : "None set up"} disabled={!options.length} />
    </div>
  );
}

export interface GroupSettings {
  name: string;
  toolType: string;
  subcategoryId: string | null;
  description: string | null;
  requiresCertification: boolean;
  certificationName: string | null;
  maintenanceIntervalDays: number | null;
  replacementCost: number | null;
  partNumber: string | null;
  preferredVendor: string | null;
  productUrl: string | null;
}

/**
 * A tool group's settings as form fields (name, toolType, subcategoryId, requiresCertification,
 * certificationName, maintenanceIntervalDays, replacementCost, description; with `ordering` also
 * partNumber, preferredVendor, productUrl). Every tool in the group shares them.
 */
export function ToolGroupFields({ subcategories, group, nameField, ordering = false, vendors = [], autoFocusName = false }: {
  subcategories: SubcategoryOption[];
  /** Editing this group (blank fields for a new one) */
  group?: Partial<GroupSettings>;
  /** In place of the plain name field */
  nameField?: React.ReactNode;
  /** Show the fields for ordering more (part number, vendor, product link) */
  ordering?: boolean;
  /** Vendor names to suggest */
  vendors?: string[];
  autoFocusName?: boolean;
}) {
  const id = useId();
  const [cert, setCert] = useState(!!group?.requiresCertification);
  return (
    <div className="space-y-4">
      {nameField ?? (
        <Field id={`${id}-name`} label="Tool group name" name="name" required maxLength={300} autoFocus={autoFocusName}
          defaultValue={group?.name ?? ""} placeholder="e.g. Cordless drill" hint={NAME_HINT} />
      )}
      <FolderFields subcategories={subcategories} toolType={group?.toolType} subcategoryId={group?.subcategoryId} requireFolder={!group} />

      <div className="space-y-3 rounded-lg border border-(--color-border) p-3">
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" name="requiresCertification" checked={cert} onChange={(e) => setCert(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-(--color-primary)" />
          <span className="text-sm text-(--color-text-primary)">
            Needs a safety certification to check out
            <span className="block text-small text-(--color-text-secondary)">Applies to every tool in the group.</span>
          </span>
        </label>
        {cert && (
          <Field id={`${id}-cert`} label="Certification name" name="certificationName" required maxLength={300}
            defaultValue={group?.certificationName ?? ""} placeholder="e.g. Drill press safety" />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-interval`} label="Maintenance every (days)" name="maintenanceIntervalDays" type="number" inputMode="numeric"
          min="1" max="3650" step="1" defaultValue={group?.maintenanceIntervalDays ?? ""} placeholder="Optional" />
        <Field id={`${id}-cost`} label="Replacement cost ($)" name="replacementCost" type="number" inputMode="decimal"
          min="0" step="0.01" defaultValue={group?.replacementCost ?? ""} placeholder="0.00" />
      </div>

      {ordering && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-part`} label="Part number" name="partNumber" maxLength={300} defaultValue={group?.partNumber ?? ""} placeholder="Optional" />
            <Field id={`${id}-vendor`} label="Vendor" name="preferredVendor" maxLength={300} defaultValue={group?.preferredVendor ?? ""}
              placeholder="Optional" list={vendors.length ? `${id}-vendors` : undefined} autoComplete="off" />
            {vendors.length > 0 && <datalist id={`${id}-vendors`}>{vendors.map((v) => <option key={v} value={v} />)}</datalist>}
          </div>
          <Field id={`${id}-url`} label="Product link" name="productUrl" type="url" inputMode="url" maxLength={2000}
            defaultValue={group?.productUrl ?? ""} placeholder="https://" />
        </>
      )}

      <MarkdownEditor name="description" label="Description" rows={3} maxLength={5000} defaultValue={group?.description ?? ""}
        hint="Optional. Shown on the tool group's page: what it's for, accessories, how to care for it." />
    </div>
  );
}

const NEW = "__new__";

/**
 * Which tool group the new tools go in: search the team's groups (listed by folder) and pick one,
 * or "+ New tool group" to set one up. Sends `groupId` for an existing group, or the new group's
 * fields (`name`, `toolType`, …) — see createToolAction.
 */
export function ToolGroupPicker({ groups, subcategories, defaultGroupId, invalid = false, onChange }: {
  groups: GroupOption[];
  subcategories: SubcategoryOption[];
  defaultGroupId?: string;
  /** The form was sent without a choice: say so */
  invalid?: boolean;
  /** The current choice: a group id, NEW for a new group, or null for none yet */
  onChange?: (choice: string | null) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const searchRef = useRef<HTMLInputElement>(null);
  const [choice, setChoiceState] = useState<string | null>(() =>
    defaultGroupId && groups.some((g) => g.id === defaultGroupId) ? defaultGroupId : groups.length === 0 ? NEW : null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // The name typed for a new group (kept when switching back and forth)
  const [newName, setNewName] = useState("");

  const setChoice = (next: string | null) => { setChoiceState(next); onChange?.(next); };
  const picked = groups.find((g) => g.id === choice) ?? null;

  // The matching groups, in folder order, then A–Z
  const q = query.trim().toLowerCase();
  const sections = useMemo(() => {
    const match = (g: GroupOption) => !q || g.name.toLowerCase().includes(q) || (g.subcategoryName ?? "").toLowerCase().includes(q)
      || toolTypeLabel(g.toolType).toLowerCase().includes(q);
    return TOOL_TYPE_OPTIONS
      .map((f) => ({ folder: f.value as string, label: f.label, groups: groups.filter((g) => g.toolType === f.value && match(g)) }))
      .filter((s) => s.groups.length > 0);
  }, [groups, q]);
  const flat = sections.flatMap((s) => s.groups);
  const exact = q ? groups.find((g) => toolGroupKey(g.name) === toolGroupKey(query)) : undefined;
  // Options the arrow keys move through: the groups, then "+ New tool group"
  const optionCount = flat.length + 1;
  const activeIndex = Math.min(active, optionCount - 1);
  const optionId = (i: number) => `${id}-opt-${i}`;

  function pick(i: number) {
    if (i < flat.length) { setChoice(flat[i].id); setQuery(""); }
    else { setNewName(query.trim() || newName); setChoice(NEW); }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((activeIndex + 1) % optionCount); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((activeIndex - 1 + optionCount) % optionCount); }
    else if (e.key === "Enter") { e.preventDefault(); pick(activeIndex); }
    else if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); setActive(0); }
  }

  // A new group
  if (choice === NEW) {
    const same = newName.trim() ? groups.find((g) => toolGroupKey(g.name) === toolGroupKey(newName)) : undefined;
    return (
      <section className="space-y-4 rounded-lg border border-(--color-primary)/40 bg-(--color-primary)/5 p-3 sm:p-4" aria-labelledby={`${id}-new`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${id}-new`} className="text-sm font-semibold text-(--color-text-primary)">New tool group</h3>
          {groups.length > 0 && (
            <button type="button" onClick={() => { setChoice(null); setTimeout(() => searchRef.current?.focus(), 0); }}
              className="text-small font-medium text-(--color-secondary) hover:underline">
              Pick an existing group instead
            </button>
          )}
        </div>
        <ToolGroupFields subcategories={subcategories}
          nameField={<NewGroupName value={newName} onChange={setNewName} same={same} onUse={(g) => setChoice(g.id)} autoFocus={groups.length > 0} />} />
      </section>
    );
  }

  // A group is picked
  if (picked) {
    return (
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-(--color-text-primary)">Tool group</p>
        <input type="hidden" name="groupId" value={picked.id} />
        <div className="flex items-center gap-3 rounded-lg border border-(--color-border) bg-(--color-surface-overlay) px-3 py-2.5">
          <Check className="h-4 w-4 shrink-0 text-(--color-success)" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold text-(--color-text-primary)">{picked.name}</p>
            <p className="text-small text-(--color-text-secondary)">
              {toolTypeLabel(picked.toolType)}{picked.subcategoryName ? ` › ${picked.subcategoryName}` : ""} · {picked.units ? `${unitCount(picked.units)} now` : "no tools now"}
            </p>
          </div>
          <button type="button" onClick={() => { setChoice(null); setTimeout(() => searchRef.current?.focus(), 0); }}
            className="shrink-0 rounded-md px-2 py-1 text-small font-medium text-(--color-secondary) hover:bg-(--color-surface)">
            Change
          </button>
        </div>
        <p className="text-small text-(--color-text-secondary)">The new tools share this group&apos;s name, folder, certification and photo.</p>
      </div>
    );
  }

  // Choosing
  return (
    <div className="space-y-1.5">
      <label htmlFor={`${id}-search`} className="block text-sm font-medium text-(--color-text-primary)">
        Tool group <span className="text-(--color-danger)" aria-hidden>*</span>
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-text-secondary)" aria-hidden />
        <input
          ref={searchRef}
          id={`${id}-search`}
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={optionId(activeIndex)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-err` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          placeholder="Search tool groups"
          className={cn(
            "h-11 w-full rounded-md border bg-(--color-surface) pl-9 pr-3 text-sm text-(--color-text-primary) placeholder:text-(--color-text-disabled) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20",
            invalid ? "border-(--color-danger)" : "border-(--color-border)",
          )}
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Tool groups"
        className="max-h-64 overflow-y-auto rounded-lg border border-(--color-border) bg-(--color-surface) py-1">
        {sections.map((s) => (
          <li key={s.folder} role="presentation">
            <p className="sticky top-0 z-[1] bg-(--color-surface) px-3 pb-1 pt-2 text-label font-semibold uppercase tracking-wide text-(--color-text-secondary)" aria-hidden>
              {s.label}
            </p>
            <ul role="group" aria-label={s.label}>
              {s.groups.map((g) => {
                const i = flat.indexOf(g);
                return (
                  <li key={g.id} id={optionId(i)} role="option" aria-selected={i === activeIndex}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)} onMouseMove={() => i !== activeIndex && setActive(i)}
                    className={cn("flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2",
                      i === activeIndex ? "bg-(--color-primary)/10" : "hover:bg-(--color-surface-overlay)")}>
                    <span className="min-w-0 break-words text-sm text-(--color-text-primary)">
                      {g.name}
                      {g.subcategoryName && <span className="text-(--color-text-secondary)"> · {g.subcategoryName}</span>}
                    </span>
                    <span className="shrink-0 text-small text-(--color-text-secondary)">{g.archived ? "retired" : unitCount(g.units)}</span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
        {flat.length === 0 && (
          <li role="presentation" className="px-3 py-2 text-small text-(--color-text-secondary)">No tool group matches &ldquo;{query.trim()}&rdquo;.</li>
        )}
        <li id={optionId(flat.length)} role="option" aria-selected={activeIndex === flat.length}
          onMouseDown={(e) => e.preventDefault()} onClick={() => pick(flat.length)} onMouseMove={() => activeIndex !== flat.length && setActive(flat.length)}
          className={cn("mt-1 flex cursor-pointer items-center gap-2 border-t border-(--color-border) px-3 py-2.5 text-sm font-medium text-(--color-secondary)",
            activeIndex === flat.length ? "bg-(--color-primary)/10" : "hover:bg-(--color-surface-overlay)")}>
          <Plus className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            New tool group{q && !exact ? <> &ldquo;{query.trim()}&rdquo;</> : ""}
          </span>
        </li>
      </ul>
      {invalid
        ? <p id={`${id}-err`} role="alert" className="text-small text-(--color-danger)">Pick a tool group, or set up a new one.</p>
        : <p className="text-small text-(--color-text-secondary)">Adding more of a tool you have? Pick its group. Something new? Make a new group.</p>}
    </div>
  );
}

/** The new group's name, with a nudge when a group by that name already exists */
function NewGroupName({ value, onChange, same, onUse, autoFocus }: {
  value: string; onChange: (v: string) => void; same?: GroupOption; onUse: (g: GroupOption) => void; autoFocus: boolean;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Field id={`${id}-name`} label="Tool group name" name="name" required maxLength={300} autoFocus={autoFocus}
        value={value} onChange={(e) => onChange(e.target.value)} placeholder="e.g. Cordless drill"
        hint={same ? undefined : NAME_HINT} />
      {same && (
        <p className="flex flex-wrap items-center gap-x-2 text-small text-(--color-text-secondary)" role="status">
          <span>There&apos;s already a <b className="text-(--color-text-primary)">{same.name}</b> group. The new tools will join it.</span>
          <button type="button" onClick={() => onUse(same)} className="font-medium text-(--color-secondary) hover:underline">Pick it</button>
        </p>
      )}
    </div>
  );
}
