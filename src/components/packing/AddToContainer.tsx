"use client";

// "Add to this drawer": the picker for what goes in a container, drawer or section — or with no
// target, the loose items (battery cart, bumpers). Three tabs:
//   Tools     — tool groups in folders. "Lives here": tick tools and they move here (their home).
//               "Packed here": any N of a group, or exact tools, packed here for competitions.
//   Part box  — an organizer that travels as one thing (Button head part box), not each fastener.
//   Other     — anything else, ticked off by hand.
//
// Using it (props are stable — other pages use them):
//
//   <AddToContainerButton target={target} data={picker} />          a button that opens it
//     target:      PickerTarget | null — { id, name (full path), kind (LocationKind), isDrawer };
//                  null = the loose items (no "Lives here"; lines get locationId null)
//     data:        PickerData from loadPickerData(db, teamId) (picker-data.ts, server-only)
//     label?, variant?, size?, className?: the button (default label from addLabel(target))
//     initialTab?: "tools" | "part-box" | "other" (default "tools")
//     onDone?:     (message) => void — after something was added or moved
//
//   <AddToContainer target data open onOpenChange initialTab? onDone? />  the window alone,
//     when you have your own button (open/onOpenChange control it).
//
// On success it toasts, closes and calls router.refresh(); errors from the actions (e.g. "that
// tool already lives in a traveling toolbox") show inside the window. Only tool managers
// (canEditLocations) should get the button — the actions refuse everyone else.

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Minus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { addPackItemAction, type PackItemInput } from "@/app/actions/packing";
import { setToolsHomeAction } from "@/app/actions/tool-locations";
import { TOOL_TYPE_OPTIONS, unitCount } from "@/lib/tools/folders";
import { CATEGORY_OPTIONS } from "@/lib/inventory/categories";
import { locationKindLabel } from "@/lib/locations";
import { conditionLabel } from "@/app/(app)/tools/[id]/unit-labels";
import { Sheet } from "./Sheet";
import type { PickerData, PickerGroup, PickerSubcategory, PickerTarget, PickerTool } from "./types";

export interface AddToContainerProps {
  /** Where things go; null = the loose items */
  target: PickerTarget | null;
  /** From loadPickerData() */
  data: PickerData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After something was added or moved (the window has closed and the page refreshed) */
  onDone?: (message: string) => void;
  /** The tab it opens on */
  initialTab?: PickerTab;
}

export type PickerTab = "tools" | "part-box" | "other";
type Mode = "home" | "plan";

/** Places tools usually live in (the rest — totes, cases, carts, sections — have things packed in them) */
const HOME_KINDS = ["DRAWER", "TOOLBOX", "CABINET", "SHELF", "OTHER"];

const errorBox = "rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-3 py-2 text-sm text-(--color-danger)";
const selectClass = "flex h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";

/** "Add to this drawer", "Add to this section", "Add to Tote 2", "Add a loose item" */
export function addLabel(target: PickerTarget | null) {
  if (!target) return "Add a loose item";
  if (target.isDrawer || target.kind === "DRAWER") return "Add to this drawer";
  if (target.kind === "SECTION") return "Add to this section";
  return `Add to this ${locationKindLabel(target.kind).toLowerCase()}`;
}

/** A button that opens the picker */
export function AddToContainerButton({ target, data, label, variant = "outline", size = "sm", className, initialTab, onDone }: {
  target: PickerTarget | null;
  data: PickerData;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
  initialTab?: PickerTab;
  onDone?: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" aria-hidden />
        {label ?? addLabel(target)}
      </Button>
      <AddToContainer target={target} data={data} open={open} onOpenChange={setOpen} initialTab={initialTab} onDone={onDone} />
    </>
  );
}

/** The picker window (mounted fresh each time it opens, so it starts empty) */
export function AddToContainer(props: AddToContainerProps) {
  return props.open ? <Picker {...props} /> : null;
}

function Picker({ target, data, onOpenChange, onDone, initialTab = "tools" }: AddToContainerProps) {
  const router = useRouter();
  const uid = useId();
  const [tab, setTab] = useState<PickerTab>(initialTab);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const where = target ? target.name : "the loose items";

  function finish(message: string) {
    toast.success(message);
    onOpenChange(false);
    router.refresh();
    onDone?.(message);
  }

  // ── Tools tab state
  const canLiveHere = !!target;
  const [mode, setModeRaw] = useState<Mode>(target && (target.isDrawer || HOME_KINDS.includes(target.kind)) ? "home" : "plan");
  const [query, setQuery] = useState("");
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [confirming, setConfirming] = useState(false);

  function setMode(m: Mode) {
    setModeRaw(m);
    setPicked(new Set());
    setCounts({});
    setErrors([]);
    setConfirming(false);
  }

  const toolsByGroup = useMemo(() => {
    const m = new Map<string, PickerTool[]>();
    for (const t of data.tools) {
      const list = m.get(t.groupId);
      if (list) list.push(t); else m.set(t.groupId, [t]);
    }
    return m;
  }, [data.tools]);
  const toolById = useMemo(() => new Map(data.tools.map((t) => [t.id, t])), [data.tools]);
  const groupById = useMemo(() => new Map(data.groups.map((g) => [g.id, g])), [data.groups]);
  const existingHere = useMemo(() => {
    const here = target?.id ?? null;
    return new Map(data.groupLines.filter((l) => l.locationId === here).map((l) => [l.toolGroupId, l.quantity]));
  }, [data.groupLines, target?.id]);

  /** Whether a tool can be ticked, and what to say next to it */
  function toolState(t: PickerTool): { note: string; disabled: boolean; done?: boolean } {
    const livesHere = !!target && t.homeLocationId === target.id;
    if (mode === "home") {
      if (livesHere) return { note: "Lives here", disabled: true, done: true };
      // Moving it into a container that goes replaces its own line in a tote (it's packed with this)
      const planned = t.plannedAt && target?.travels ? ` · its line in ${t.plannedAt} comes off the list` : t.plannedAt ? ` · planned for ${t.plannedAt}` : "";
      return { note: (t.home ? `Now in ${t.home}` : "No home yet") + planned, disabled: false };
    }
    if (livesHere) return { note: "Lives here — packed with it", disabled: true, done: true };
    if (t.homeTravels) return { note: `Lives in ${t.home} — packed with it`, disabled: true };
    if (t.plannedAt) return { note: `Planned for ${t.plannedAt}`, disabled: true };
    return { note: t.home ? `Lives in ${t.home}` : "No home yet", disabled: false };
  }

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const out: { group: PickerGroup; tools: PickerTool[]; tagHit: boolean }[] = [];
    for (const g of data.groups) {
      const tools = toolsByGroup.get(g.id) ?? [];
      if (!q) { out.push({ group: g, tools, tagHit: false }); continue; }
      const nameHit = g.name.toLowerCase().includes(q) || !!g.subcategoryName?.toLowerCase().includes(q);
      const tagged = tools.filter((t) => t.assetTag?.toLowerCase().includes(q));
      if (nameHit) out.push({ group: g, tools, tagHit: false });
      else if (tagged.length) out.push({ group: g, tools: tagged, tagHit: true });
    }
    return out;
  }, [data.groups, toolsByGroup, q]);

  const toggleGroup = (id: string) => setOpenGroups((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleTool = (id: string, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const setCount = (id: string, v: number) => setCounts((c) => ({ ...c, [id]: Math.max(0, Math.min(99, v)) }));

  const pickedCount = picked.size;
  const groupCount = Object.values(counts).filter((n) => n > 0).length;
  const toolLabel = (t: PickerTool) => `${groupById.get(t.groupId)?.name ?? "Tool"}${t.assetTag ? ` · ${t.assetTag}` : ""}`;
  const moving = mode === "home" && target ? [...picked].map((id) => toolById.get(id)).filter((t): t is PickerTool => !!t && !!t.home && t.homeLocationId !== target.id) : [];

  function submitTools() {
    setErrors([]);
    if (mode === "home") {
      if (!target || !pickedCount) return;
      if (moving.length && !confirming) { setConfirming(true); return; }
      start(async () => {
        const res = await setToolsHomeAction(target.id, [...picked]);
        if (!res.success) { setErrors([res.error]); setConfirming(false); return; }
        finish(pickedCount === 1 ? `${toolLabel(toolById.get([...picked][0])!)} now lives in ${target.name}.` : `${unitCount(pickedCount)} now live in ${target.name}.`);
      });
      return;
    }
    const jobs: { key: string; name: string; input: PackItemInput }[] = [
      ...Object.entries(counts).filter(([, n]) => n > 0).map(([gid, n]) => ({
        key: `g:${gid}`, name: `${n} × ${groupById.get(gid)?.name ?? "tool group"}`,
        input: { kind: "TOOL_GROUP" as const, toolGroupId: gid, quantity: n, locationId: target?.id ?? null },
      })),
      ...[...picked].map((tid) => ({
        key: `t:${tid}`, name: toolById.get(tid) ? toolLabel(toolById.get(tid)!) : "Tool",
        input: { kind: "TOOL" as const, toolId: tid, quantity: 1, locationId: target?.id ?? null },
      })),
    ];
    if (!jobs.length) return;
    start(async () => {
      const failed: string[] = [];
      let added = 0;
      for (const j of jobs) {
        const res = await addPackItemAction(j.input);
        if (res.success) {
          added++;
          if (j.key.startsWith("g:")) setCount(j.key.slice(2), 0);
          else toggleTool(j.key.slice(2), false);
        } else failed.push(`${j.name}: ${res.error}`);
      }
      const what = `${added} thing${added === 1 ? "" : "s"}`;
      if (failed.length) {
        setErrors(failed);
        if (added) { toast.success(`Added ${what} to ${where}.`); router.refresh(); }
        return;
      }
      finish(`Added ${what} to ${where}.`);
    });
  }

  // ── Part box and Other tabs
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [subcategoryId, setSubcategoryId] = useState("");

  function switchTab(t: PickerTab) {
    if (t === tab) return;
    setTab(t);
    setErrors([]);
    setConfirming(false);
  }

  function submitItem(e: React.FormEvent) {
    e.preventDefault();
    setErrors([]);
    const kind = tab === "part-box" ? "PART_BOX" : "OTHER";
    start(async () => {
      const res = await addPackItemAction({
        kind, label, notes: note, quantity: Number(quantity) || 1, locationId: target?.id ?? null,
        subcategoryId: kind === "PART_BOX" ? subcategoryId || null : null,
      });
      if (!res.success) { setErrors([res.error]); return; }
      finish(`Added ${label.trim()} to ${where}.`);
    });
  }

  const tabs: { key: PickerTab; label: string }[] = [
    { key: "tools", label: "Tools" },
    { key: "part-box", label: "Part box" },
    { key: "other", label: "Other item" },
  ];
  const formId = `${uid}-form`;

  const header = (
    <div className="space-y-3">
      <div role="tablist" aria-label="What to add" className="flex gap-1 rounded-md bg-(--color-surface-overlay) p-1">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" id={`${uid}-tab-${t.key}`} aria-selected={tab === t.key} aria-controls={`${uid}-panel`}
            onClick={() => switchTab(t.key)}
            className={cn("min-h-9 flex-1 rounded px-3 py-1.5 text-sm font-medium transition-colors",
              tab === t.key ? "bg-(--color-surface) text-(--color-text-primary) shadow-sm" : "text-(--color-text-secondary) hover:text-(--color-text-primary)")}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "tools" && !confirming && (
        <>
          {canLiveHere && (
            <div role="radiogroup" aria-label="How the tools go here" className="flex flex-wrap gap-2">
              {([["home", "Lives here"], ["plan", "Goes in here"]] as const).map(([m, text]) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                  className={cn("min-h-9 rounded-full border px-3 text-sm font-medium transition-colors",
                    mode === m ? "border-(--color-primary) bg-(--color-primary)/10 text-(--color-primary)" : "border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)")}>
                  {text}
                </button>
              ))}
            </div>
          )}
          <p className="text-small text-(--color-text-secondary)">
            {mode === "home"
              ? <>Tick the tools that live in {where}. They move here from wherever they are now, and go wherever it goes.</>
              : <>Pick how many of a kind to pack (any of them will do), or open a group and tick exact tools.</>}
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-text-secondary)" aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tools or tags"
              aria-label="Search tools or tags"
              className="h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) pl-9 pr-3 text-sm text-(--color-text-primary) placeholder:text-(--color-text-disabled) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20" />
          </div>
        </>
      )}
    </div>
  );

  let footer: React.ReactNode;
  if (tab === "tools" && confirming) {
    footer = (
      <>
        <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending}>Back</Button>
        <Button type="button" className="ml-auto" onClick={submitTools} isLoading={pending}>Move {pickedCount === 1 ? "it" : "them"} here</Button>
      </>
    );
  } else if (tab === "tools") {
    const summary = mode === "home"
      ? (pickedCount ? `${unitCount(pickedCount)} picked` : "Nothing picked yet")
      : (pickedCount + groupCount ? `${pickedCount + groupCount} to add` : "Nothing picked yet");
    footer = (
      <>
        <span className="text-small text-(--color-text-secondary)" aria-live="polite">{summary}</span>
        <Button type="button" variant="outline" className="ml-auto" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
        <Button type="button" onClick={submitTools} isLoading={pending} disabled={mode === "home" ? !pickedCount : !(pickedCount + groupCount)}>
          {mode === "home" ? "Move here" : "Add"}
        </Button>
      </>
    );
  } else {
    footer = (
      <>
        <Button type="button" variant="outline" className="ml-auto" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
        <Button type="submit" form={formId} isLoading={pending} disabled={!label.trim()}>{tab === "part-box" ? "Add part box" : "Add item"}</Button>
      </>
    );
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => { if (!pending) onOpenChange(o); }}
      title={target ? `Add to ${target.name}` : "Add a loose item"}
      description={target ? undefined : "Things that travel on their own, not in a container: the battery cart, bumpers."}
      header={header}
      footer={footer}
    >
      <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${tab}`} className="space-y-3">
        {errors.length > 0 && (
          <div role="alert" className={errorBox}>
            {errors.length === 1 ? errors[0] : <ul className="list-disc space-y-1 pl-4">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
          </div>
        )}

        {tab === "tools" && confirming && (
          <div className="space-y-3">
            <p className="text-h3 text-(--color-text-primary)">Move {moving.length === 1 ? "this tool" : `these ${moving.length} tools`} here?</p>
            <p className="text-small text-(--color-text-secondary)">A tool lives in one place. From now on {moving.length === 1 ? "it lives" : "they live"} in {where}.</p>
            <ul className="divide-y divide-(--color-border) rounded-md border border-(--color-border)">
              {moving.map((t) => (
                <li key={t.id} className="px-3 py-2">
                  <p className="text-sm font-medium text-(--color-text-primary) break-words">{toolLabel(t)}</p>
                  <p className="text-small text-(--color-text-secondary) break-words">Now in {t.home}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === "tools" && !confirming && (
          data.groups.length === 0 ? (
            <div className="py-8 text-center text-body text-(--color-text-secondary)">
              No tools yet. <Link href="/tools" className="font-medium text-(--color-secondary) hover:underline">Add tools</Link> first, or add a part box or other item.
            </div>
          ) : visible.length === 0 ? (
            <p className="py-8 text-center text-body text-(--color-text-secondary)">No tools match &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <div className="space-y-4" aria-busy={pending}>
              {TOOL_TYPE_OPTIONS.map((f) => {
                const list = visible.filter((v) => v.group.toolType === f.value);
                if (!list.length) return null;
                return (
                  <section key={f.value} aria-labelledby={`${uid}-f-${f.value}`}>
                    <h3 id={`${uid}-f-${f.value}`} className="mb-1 text-xs font-semibold uppercase tracking-wide text-(--color-text-secondary)">{f.label}</h3>
                    <ul className="divide-y divide-(--color-border)">
                      {list.map(({ group: g, tools, tagHit }) => {
                        const expanded = tagHit || openGroups.has(g.id);
                        const inGroup = tools.filter((t) => picked.has(t.id)).length;
                        const existing = existingHere.get(g.id);
                        const pickable = tools.filter((t) => !toolState(t).disabled);
                        const panelId = `${uid}-g-${g.id}`;
                        return (
                          <li key={g.id} className="py-1.5">
                            <div className="flex items-center gap-2">
                              <button type="button" onClick={() => toggleGroup(g.id)} aria-expanded={expanded} aria-controls={panelId}
                                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left hover:bg-(--color-surface-overlay)">
                                <ChevronRight className={cn("h-4 w-4 shrink-0 text-(--color-text-secondary) transition-transform", expanded && "rotate-90")} aria-hidden />
                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-(--color-text-primary) break-words">{g.name}</span>
                                  <span className="block text-small text-(--color-text-secondary)">
                                    {g.subcategoryName ? `${g.subcategoryName} · ` : ""}{unitCount(g.units)}
                                    {inGroup > 0 && <span className="font-medium text-(--color-primary)"> · {inGroup} picked</span>}
                                  </span>
                                </span>
                              </button>
                              {mode === "plan" && (existing
                                ? <Badge variant="info" className="shrink-0">{existing} here</Badge>
                                : <Stepper value={counts[g.id] ?? 0} onChange={(v) => setCount(g.id, v)} label={`How many of any ${g.name}`} disabled={pending} />)}
                            </div>
                            {expanded && (
                              <div id={panelId} className="ml-6 mt-1 space-y-1">
                                {mode === "plan" && existing !== undefined && (
                                  <p className="text-small text-(--color-text-secondary)">Already planned here — change how many on the page.</p>
                                )}
                                {tools.length === 0 ? (
                                  <p className="py-1 text-small text-(--color-text-secondary)">No tools in use in this group.</p>
                                ) : (
                                  <>
                                    {mode === "home" && pickable.length > 1 && (
                                      <button type="button" className="text-small font-medium text-(--color-secondary) hover:underline"
                                        onClick={() => setPicked((s) => { const n = new Set(s); const all = pickable.every((t) => n.has(t.id)); for (const t of pickable) { if (all) n.delete(t.id); else n.add(t.id); } return n; })}>
                                        {pickable.every((t) => picked.has(t.id)) ? "Untick all" : "Tick all"}
                                      </button>
                                    )}
                                    <ul>
                                      {tools.map((t) => {
                                        const s = toolState(t);
                                        return (
                                          <li key={t.id}>
                                            <label className={cn("flex min-h-11 items-start gap-3 rounded-md px-2 py-2", s.disabled ? "opacity-60" : "cursor-pointer hover:bg-(--color-surface-overlay)")}>
                                              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-(--color-primary)"
                                                checked={s.done || picked.has(t.id)} disabled={s.disabled || pending}
                                                onChange={(e) => toggleTool(t.id, e.target.checked)} />
                                              <span className="min-w-0 flex-1">
                                                <span className="text-sm text-(--color-text-primary)">
                                                  <span className="font-mono">{t.assetTag ?? "No tag"}</span>
                                                  <span className="text-(--color-text-secondary)"> · {conditionLabel(t.condition)}</span>
                                                </span>
                                                <span className="block text-small text-(--color-text-secondary) break-words">{s.note}</span>
                                              </span>
                                            </label>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  </>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )
        )}

        {tab !== "tools" && (
          <form id={formId} onSubmit={submitItem} className="space-y-4">
            {tab === "part-box" && (
              <p className="text-small text-(--color-text-secondary)">
                A small parts organizer that travels as one thing — no need to list every fastener in it.
              </p>
            )}
            <Field id={`${uid}-label`} label="Name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} required autoFocus
              placeholder={tab === "part-box" ? "e.g. Button head part box" : "e.g. Battery cart, spare bumpers"} />
            <Field id={`${uid}-note`} label={tab === "part-box" ? "What's in it (optional)" : "Notes (optional)"} value={note}
              onChange={(e) => setNote(e.target.value)} maxLength={300}
              placeholder={tab === "part-box" ? "e.g. #10-32 and 1/4-20, 3/8–1 in" : undefined} />
            <Field id={`${uid}-qty`} label="How many" type="number" inputMode="numeric" min={1} max={99} value={quantity}
              onChange={(e) => setQuantity(e.target.value)} className="max-w-32" />
            {tab === "part-box" && <SubcategorySelect id={`${uid}-sub`} subcategories={data.subcategories} value={subcategoryId} onChange={setSubcategoryId} />}
          </form>
        )}
      </div>
    </Sheet>
  );
}

/** − 0 + : how many of any of a group's tools */
function Stepper({ value, onChange, label, disabled }: { value: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center gap-1">
      <span className="hidden text-small text-(--color-text-secondary) min-[400px]:inline">Any</span>
      <Button type="button" size="icon" variant="outline" aria-label="One fewer" disabled={disabled || value <= 0} onClick={() => onChange(value - 1)}>
        <Minus className="h-4 w-4" aria-hidden />
      </Button>
      <span className={cn("w-6 text-center text-sm tabular-nums", value ? "font-semibold text-(--color-text-primary)" : "text-(--color-text-secondary)")} aria-live="polite">
        {value}
      </span>
      <Button type="button" size="icon" variant="outline" aria-label="One more" disabled={disabled || value >= 99} onClick={() => onChange(value + 1)}>
        <Plus className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

/** The inventory sub-category a part box usually holds, by inventory category */
export function SubcategorySelect({ id, subcategories, value, onChange }: {
  id: string;
  subcategories: PickerSubcategory[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-(--color-text-primary)">Usually holds (optional)</label>
      <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-hint`}>
        <option value="">Nothing in particular</option>
        {CATEGORY_OPTIONS.map((c) => {
          const list = subcategories.filter((s) => s.category === c.value);
          return list.length ? (
            <optgroup key={c.value} label={c.label}>
              {list.map((s) => <option key={s.id} value={s.id}>{c.label} › {s.name}</option>)}
            </optgroup>
          ) : null;
        })}
      </select>
      <p id={`${id}-hint`} className="mt-1 text-small text-(--color-text-secondary)">
        {subcategories.length
          ? "An inventory sub-category. Its items show under the part box, so people know what's usually in it."
          : <>The team has no inventory sub-categories yet. <Link href="/inventory/subcategories" className="font-medium text-(--color-secondary) hover:underline">Set them up</Link> to say what a box usually holds.</>}
      </p>
    </div>
  );
}
