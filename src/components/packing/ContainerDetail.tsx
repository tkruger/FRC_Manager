"use client";

// A container's page body (a toolbox, tote, shelf…), the same under Packing and Tools › Locations:
// its code and QR, whether it goes to competitions, and one card per drawer or section with the
// tools that live there, the things packed there, and "Add to this drawer".

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { usePageAction } from "@/components/page-actions";
import { cn } from "@/lib/utils";
import {
  clearToolHomeAction, createLocationAction, deleteLocationAction, locationUsageAction, moveLocationAction, updateLocationAction,
} from "@/app/actions/tool-locations";
import { LOCATION_KIND_OPTIONS, PATH_SEP, TOP_LEVEL_KINDS, childKindFor, locationKindLabel } from "@/lib/locations";
import { unitCount } from "@/lib/tools/folders";
import { CONDITION_BADGE } from "@/app/(app)/tools/tool-helpers";
import { conditionLabel } from "@/app/(app)/tools/[id]/unit-labels";
import { AddToContainerButton } from "./AddToContainer";
import { CONTAINER_ACTIONS } from "./container-actions";
import { LocationCodePanel, LocationQrButton } from "./LocationQr";
import { PackLineList } from "./PackLineList";
import type { AreaView, ContainerView, HomeToolView, MoveTarget, PackLineView, PartBoxItem, PickerData, PickerTarget } from "./types";

const errorBox = "rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-3 py-2 text-sm text-(--color-danger)";
const selectClass = "flex h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";
const inputClass = "h-9 min-w-0 flex-1 rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";

export interface ContainerDetailProps {
  container: ContainerView;
  /** Its drawers or sections, in order */
  areas: AreaView[];
  /** Tools that live in it or its drawers */
  tools: HomeToolView[];
  /** Lines planned for it or its drawers */
  lines: PackLineView[];
  picker: PickerData;
  moveTargets: MoveTarget[];
  partBoxItems: Record<string, PartBoxItem[]>;
  /** Tool managers: build it and choose what's in it */
  canEdit: boolean;
  /** Where to go once it's deleted */
  backHref: string;
}

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"}`;

/** "5 tools · 2 more to pack", or "Empty" */
function contentsText(tools: number, lines: number) {
  const parts = [tools ? unitCount(tools) : "", lines ? `${lines} more to pack` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Empty";
}

export function ContainerDetail(props: ContainerDetailProps) {
  const { container, areas, tools, lines, canEdit } = props;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const childWord = childKindFor(container.kind) === "DRAWER" ? "drawer" : "section";
  const kindWord = locationKindLabel(container.kind).toLowerCase();

  function setTravels(on: boolean) {
    setError(null);
    start(async () => {
      const res = await updateLocationAction(container.id, { travels: on });
      if (!res.success) { setError(res.error); return; }
      toast.success(on ? `${container.name} now goes to competitions.` : `${container.name} now stays in the shop.`);
      router.refresh();
    });
  }

  function remove() {
    setError(null);
    start(async () => {
      const u = await locationUsageAction(container.id);
      if (!u) { setError("Couldn't check what's in it. Only tool managers can delete it."); return; }
      const parts = [
        u.drawers ? `its ${u.drawers} ${childWord}${u.drawers === 1 ? "" : "s"} (and their codes)` : "",
        u.tools ? `${unitCount(u.tools)} live${u.tools === 1 ? "s" : ""} in it — they keep the name as plain text` : "",
        u.lines ? `${things(u.lines)} planned for it become loose items` : "",
      ].filter(Boolean);
      const msg = `Delete ${container.name}? Its code (${container.code}) stops working.${parts.length ? `\n\nThis also deletes ${parts[0]}${parts.length > 1 ? `; ${parts.slice(1).join("; ")}` : ""}.` : ""}`;
      if (!confirm(msg)) return;
      const res = await deleteLocationAction(container.id);
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? `Deleted ${container.name}.`);
      router.push(props.backHref);
    });
  }

  // The header's Edit, Add a drawer and Delete
  usePageAction(CONTAINER_ACTIONS.edit, () => setEditing(true));
  usePageAction(CONTAINER_ACTIONS.addArea, () => setAdding(true));
  usePageAction(CONTAINER_ACTIONS.remove, () => remove());

  const topTools = tools.filter((t) => t.locationId === container.id);
  const topLines = lines.filter((l) => l.locationId === container.id);
  const containerTarget: PickerTarget = { id: container.id, name: container.name, kind: container.kind, isDrawer: false, travels: container.travels };

  return (
    <div className="space-y-6">
      {error && <p role="alert" className={errorBox}>{error}</p>}

      {/* About it */}
      <section className="card flex flex-col gap-4 sm:flex-row sm:items-start" aria-label={`About ${container.name}`}>
        <div className="min-w-0 flex-1 space-y-3">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-(--color-text-secondary)">Kind</dt>
            <dd className="text-(--color-text-primary)">{locationKindLabel(container.kind)}</dd>
            <dt className="text-(--color-text-secondary)">Code</dt>
            <dd className="font-mono text-(--color-text-primary)">{container.code}</dd>
            <dt className="text-(--color-text-secondary)">In it</dt>
            <dd className="text-(--color-text-primary)">
              {contentsText(tools.length, lines.length)}
              {areas.length > 0 && <span className="text-(--color-text-secondary)"> in {areas.length} {childWord}{areas.length === 1 ? "" : "s"}</span>}
            </dd>
          </dl>

          {canEdit ? (
            <div className="flex items-start gap-3">
              {/* The button is the (44px on phones) tap target; the visible switch is the inner track */}
              <button type="button" role="switch" aria-checked={container.travels} aria-labelledby="travels-label" aria-describedby="travels-hint"
                disabled={pending} onClick={() => setTravels(!container.travels)}
                className="mt-0.5 flex shrink-0 pointer-coarse:-mt-2.5 items-center justify-center rounded-full disabled:opacity-50">
                <span className={cn("relative block h-6 w-11 rounded-full transition-colors",
                  container.travels ? "bg-(--color-primary)" : "bg-(--color-border-strong)")}>
                  <span className={cn("absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", container.travels ? "translate-x-[22px]" : "translate-x-0.5")} />
                </span>
              </button>
              <div>
                <p id="travels-label" className="text-sm font-medium text-(--color-text-primary)">Goes to competitions</p>
                <p id="travels-hint" className="text-small text-(--color-text-secondary)">
                  {container.travels
                    ? `It's on the Packing tab, and everything in it gets packed${areas.length ? `, ${childWord}s and all` : ""}.`
                    : "Turn on to put it on the Packing tab and pack what's in it."}
                </p>
              </div>
            </div>
          ) : (
            <Badge variant={container.travels ? "info" : "neutral"}>{container.travels ? "Goes to competitions" : "Stays in the shop"}</Badge>
          )}

          {container.notes && <p className="whitespace-pre-line text-body text-(--color-text-secondary) break-words">{container.notes}</p>}

          {!container.travels && lines.length > 0 && (
            <p className="rounded-md border border-(--color-warning)/30 bg-(--color-warning)/10 px-3 py-2 text-sm text-(--color-text-primary)">
              It doesn&apos;t go to competitions, so the {things(lines.length)} planned here {lines.length === 1 ? "isn't" : "aren't"} packed.
            </p>
          )}
        </div>
        <div className="self-center sm:self-start">
          <LocationCodePanel code={container.code} name={container.name} size={112} hint={false} />
        </div>
      </section>

      {/* What's in it */}
      {areas.length === 0 ? (
        <AreaCard {...props} area={null} target={containerTarget} areaTools={topTools} areaLines={topLines} />
      ) : (
        <section className="space-y-3" aria-label={`${childWord === "drawer" ? "Drawers" : "Sections"}`}>
          <h2 className="text-h2 text-(--color-text-primary)">{childWord === "drawer" ? "Drawers" : "Sections"}</h2>
          {/* Things in the container itself: always offered for a tote's sections (pack "anywhere in the tote") */}
          {(topTools.length > 0 || topLines.length > 0 || (canEdit && childWord === "section")) && (
            <AreaCard {...props} area={null} target={containerTarget} areaTools={topTools} areaLines={topLines}
              title={`In the ${kindWord}, not in a ${childWord}`} />
          )}
          {areas.map((a, i) => (
            <AreaCard key={a.id} {...props} area={a} index={i}
              target={{ id: a.id, name: `${container.name}${PATH_SEP}${a.name}`, kind: a.kind, isDrawer: a.kind === "DRAWER", travels: container.travels }}
              areaTools={tools.filter((t) => t.locationId === a.id)} areaLines={lines.filter((l) => l.locationId === a.id)} />
          ))}
        </section>
      )}

      {canEdit && (
        adding
          ? <AddAreaForm container={container} areas={areas} childWord={childWord} onClose={() => setAdding(false)} />
          : (
            <Button type="button" variant="outline" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Add a {childWord}
            </Button>
          )
      )}

      {canEdit && <EditContainerDialog container={container} open={editing} onOpenChange={setEditing} />}
    </div>
  );
}

/** One drawer or section (or the container itself when it has none) */
function AreaCard({ container, area, index = 0, areas, target, areaTools, areaLines, title, canEdit, picker, moveTargets, partBoxItems }: ContainerDetailProps & {
  area: AreaView | null;
  index?: number;
  target: PickerTarget;
  areaTools: HomeToolView[];
  areaLines: PackLineView[];
  title?: string;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const headingId = useId();
  const word = area ? locationKindLabel(area.kind).toLowerCase() : locationKindLabel(container.kind).toLowerCase();

  function run(p: () => Promise<{ success: boolean; error?: string; message?: string }>, after?: (msg?: string) => void) {
    setError(null);
    start(async () => {
      const res = await p();
      if (!res.success) { setError(res.error ?? "Something went wrong. Try again."); return; }
      after?.(res.message);
      router.refresh();
    });
  }

  function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (!area || renaming === null) return;
    run(() => updateLocationAction(area.id, { name: renaming }), () => setRenaming(null));
  }

  function removeArea() {
    if (!area) return;
    setError(null);
    start(async () => {
      const u = await locationUsageAction(area.id);
      if (!u) { setError(`Couldn't check what's in it. Only tool managers can delete a ${word}.`); return; }
      const parts = [
        u.tools ? `${unitCount(u.tools)} live${u.tools === 1 ? "s" : ""} there — they keep "${target.name}" as plain text` : "",
        u.lines ? `${things(u.lines)} planned there become loose items` : "",
      ].filter(Boolean);
      if (!confirm(`Delete ${area.name}? Its code (${area.code}) stops working.${parts.length ? `\n\n${parts.join("; ")}.` : ""}`)) return;
      const res = await deleteLocationAction(area.id);
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? `Deleted ${area.name}.`);
      router.refresh();
    });
  }

  function takeOut(t: HomeToolView) {
    const name = `${t.groupName}${t.assetTag ? ` · ${t.assetTag}` : ""}`;
    if (!confirm(`Take ${name} out of ${target.name}? It won't have a home until it's put away somewhere.`)) return;
    run(() => clearToolHomeAction(t.id), () => toast.success(`${name} no longer lives in ${target.name}.`));
  }

  const empty = !areaTools.length && !areaLines.length;
  const heading = title ?? (area ? area.name : "What's in it");

  return (
    <section id={area ? `loc-${area.id}` : undefined} aria-labelledby={headingId} aria-busy={pending}
      className="card scroll-mt-24 space-y-3 target:ring-2 target:ring-(--color-primary)">
      <div className="flex flex-wrap items-start gap-3">
        {area && <LocationQrButton code={area.code} name={target.name} />}
        {/* A real minimum width, so on a phone the buttons wrap below instead of squeezing the name */}
        <div className="min-w-36 flex-1">
          {renaming !== null ? (
            <form onSubmit={saveName} className="flex flex-wrap gap-2">
              <label htmlFor={`${headingId}-name`} className="sr-only">Name of the {word}</label>
              <input id={`${headingId}-name`} className={inputClass} value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={80} autoFocus
                onKeyDown={(e) => { if (e.key === "Escape") setRenaming(null); }} />
              <Button type="submit" size="sm" isLoading={pending} disabled={!renaming.trim()}>Save</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setRenaming(null)} disabled={pending}>Cancel</Button>
            </form>
          ) : (
            <>
              <h3 id={headingId} className="text-h3 text-(--color-text-primary) break-words">{heading}</h3>
              <p className="text-small text-(--color-text-secondary)">
                {area && <><span className="font-mono">{area.code}</span> · </>}
                {contentsText(areaTools.length, areaLines.length)}
              </p>
            </>
          )}
        </div>
        {canEdit && area && renaming === null && (
          <div className="flex flex-wrap items-center gap-1">
            <Button size="icon" variant="ghost" aria-label={`Move ${area.name} up`} disabled={index === 0 || pending}
              onClick={() => run(() => moveLocationAction(area.id, "up"))}><ArrowUp className="h-4 w-4" aria-hidden /></Button>
            <Button size="icon" variant="ghost" aria-label={`Move ${area.name} down`} disabled={index === areas.length - 1 || pending}
              onClick={() => run(() => moveLocationAction(area.id, "down"))}><ArrowDown className="h-4 w-4" aria-hidden /></Button>
            <Button size="sm" variant="outline" onClick={() => setRenaming(area.name)} disabled={pending}>Rename</Button>
            <Button size="sm" variant="dangerOutline" onClick={removeArea} disabled={pending}>Delete</Button>
          </div>
        )}
      </div>

      {error && <p role="alert" className={errorBox}>{error}</p>}

      {empty ? (
        <p className="text-small text-(--color-text-secondary)">
          Nothing here yet.{canEdit
            ? (target.isDrawer || ["TOOLBOX", "CABINET", "SHELF"].includes(target.kind)
              ? ` Add the tools that live in this ${word}, or a part box.`
              : ` Add what gets packed in this ${word}: tools, a part box or anything else.`)
            : ""}
        </p>
      ) : (
        <>
          {areaTools.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-(--color-text-secondary)">Lives here</h4>
              <ul className="divide-y divide-(--color-border)">
                {areaTools.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <Link href={`/tools/${t.id}`} className="min-w-0 flex-1 text-sm font-medium text-(--color-text-primary) hover:text-(--color-primary) hover:underline break-words">
                      {t.groupName}{t.assetTag && <span className="font-mono font-normal text-(--color-text-secondary)"> · {t.assetTag}</span>}
                    </Link>
                    <Badge variant={CONDITION_BADGE[t.condition] ?? "neutral"}>{conditionLabel(t.condition)}</Badge>
                    {canEdit && (
                      <Button size="sm" variant="ghost" onClick={() => takeOut(t)} disabled={pending} aria-label={`Take ${t.groupName} ${t.assetTag ?? ""} out of here`}>
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {areaLines.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-(--color-text-secondary)">Goes in here</h4>
              <PackLineList lines={areaLines} canEdit={canEdit} moveTargets={moveTargets} subcategories={picker.subcategories} partBoxItems={partBoxItems} />
            </div>
          )}
        </>
      )}

      {canEdit && <AddToContainerButton target={target} data={picker} />}
    </section>
  );
}

/** "+ Drawer": a new drawer or section at the bottom */
function AddAreaForm({ container, areas, childWord, onClose }: { container: ContainerView; areas: AreaView[]; childWord: string; onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const ref = useRef<HTMLFormElement>(null);
  const first = childWord === "drawer" ? "Drawer" : "Section";
  const suggested = (() => {
    const taken = new Set(areas.map((a) => a.name.toLowerCase()));
    let n = areas.length + 1;
    while (taken.has(`${first} ${n}`.toLowerCase())) n++;
    return `${first} ${n}`;
  })();
  const [name, setName] = useState(suggested);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createLocationAction({ name, parentId: container.id });
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? `Added ${name.trim()}.`);
      onClose();
      router.refresh();
    });
  }

  return (
    <form ref={ref} onSubmit={submit} className="card space-y-3">
      <Field id={`${id}-name`} label={`New ${childWord}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus
        hint={`It goes at the bottom with its own code. Move it up with the arrows.`} />
      {error && <p role="alert" className={errorBox}>{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" isLoading={pending} disabled={!name.trim()}>Add {childWord}</Button>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}

/** Edit the container: name, kind, notes */
function EditContainerDialog({ container, open, onOpenChange }: { container: ContainerView; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`Edit ${container.name}`} description="Tools that live here follow a new name.">
        <EditContainerForm container={container} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditContainerForm({ container, onClose }: { container: ContainerView; onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(container.name);
  const [kind, setKind] = useState(container.kind);
  const [notes, setNotes] = useState(container.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await updateLocationAction(container.id, { name, kind, notes });
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? "Saved.");
      onClose();
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id={`${id}-name`} label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
      <div className="flex flex-col">
        <label htmlFor={`${id}-kind`} className="mb-1.5 block text-sm font-medium text-(--color-text-primary)">Kind</label>
        <select id={`${id}-kind`} className={selectClass} value={kind} onChange={(e) => setKind(e.target.value)}>
          {LOCATION_KIND_OPTIONS.filter((k) => TOP_LEVEL_KINDS.includes(k.value)).map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
      </div>
      <Textarea id={`${id}-notes`} label="Notes (optional)" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500}
        placeholder="e.g. Lives under the drill press; the key is on the lanyard." />
      {error && <p role="alert" className={errorBox}>{error}</p>}
      <DialogFooter className="justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="submit" isLoading={pending} disabled={!name.trim()}>Save</Button>
      </DialogFooter>
    </form>
  );
}
