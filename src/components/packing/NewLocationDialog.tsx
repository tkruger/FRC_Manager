"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { usePageAction } from "@/components/page-actions";
import { createLocationAction } from "@/app/actions/tool-locations";
import {
  LOCATION_KIND_OPTIONS, MAX_CHILDREN, TOP_LEVEL_KINDS, TRAVEL_KINDS, childKindFor, locationHref, type LocationKindValue,
} from "@/lib/locations";

const errorBox = "rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-3 py-2 text-sm text-(--color-danger)";
const selectClass = "flex h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";

const PLACEHOLDER: Record<string, string> = {
  TOOLBOX: "e.g. Red toolbox", TOTE: "e.g. Tote 2", CASE: "e.g. Pit case", CART: "e.g. Battery cart",
  SHELF: "e.g. Shelf A", CABINET: "e.g. Hand tool cabinet", OTHER: "e.g. Pegboard",
};
/** How many drawers a new one starts with */
const DEFAULT_CHILDREN: Record<string, number> = { TOOLBOX: 5, CABINET: 4 };

export interface NewLocationDialogProps {
  /** Open it when this page action fires (a header button) */
  action?: string;
  /** Control it yourself instead */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** What it starts as (default: Toolbox) */
  defaultKind?: LocationKindValue;
  /** The kinds offered (default: every kind of place) */
  kinds?: LocationKindValue[];
  /** After it's made (default: go to its page) */
  onCreated?: (loc: { id: string; travels: boolean }) => void;
}

/**
 * "+ Location" / "+ Toolbox" / "+ Tote": name, kind, whether it goes to competitions, and its
 * drawers or sections, made in one go. Tool managers only (the action checks).
 */
export function NewLocationDialog({ action, open: openProp, onOpenChange, defaultKind = "TOOLBOX", kinds = TOP_LEVEL_KINDS, onCreated }: NewLocationDialogProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = onOpenChange ?? setOpenState;
  usePageAction(action, () => setOpen(true));
  const title = kinds.length === 1 ? `New ${LOCATION_KIND_OPTIONS.find((k) => k.value === kinds[0])?.label.toLowerCase() ?? "location"}` : "New location";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={title} description="Each one gets its own code (LOC-0012), and so does each drawer or section.">
        <NewLocationForm defaultKind={kinds.includes(defaultKind) ? defaultKind : kinds[0]} kinds={kinds} onClose={() => setOpen(false)} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}

function NewLocationForm({ defaultKind, kinds, onClose, onCreated }: {
  defaultKind: LocationKindValue;
  kinds: LocationKindValue[];
  onClose: () => void;
  onCreated?: (loc: { id: string; travels: boolean }) => void;
}) {
  const router = useRouter();
  const id = useId();
  const [kind, setKindRaw] = useState<LocationKindValue>(defaultKind);
  const [name, setName] = useState("");
  const [children, setChildren] = useState(String(DEFAULT_CHILDREN[defaultKind] ?? 0));
  const [topTray, setTopTray] = useState(false);
  const [travels, setTravels] = useState(TRAVEL_KINDS.includes(defaultKind));
  const [travelsTouched, setTravelsTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const childWord = childKindFor(kind) === "DRAWER" ? "drawer" : "section";

  function setKind(k: LocationKindValue) {
    setKindRaw(k);
    setChildren(String(DEFAULT_CHILDREN[k] ?? 0));
    if (k !== "TOOLBOX") setTopTray(false);
    if (!travelsTouched) setTravels(TRAVEL_KINDS.includes(k));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createLocationAction({ name, kind, travels, children: Number(children) || 0, topTray: kind === "TOOLBOX" && topTray });
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? `Added ${name.trim()}.`);
      onClose();
      const made = { id: res.id!, travels };
      if (onCreated) onCreated(made);
      else router.push(locationHref(made));
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {kinds.length > 1 && (
        <div className="flex flex-col">
          <label htmlFor={`${id}-kind`} className="mb-1.5 block text-sm font-medium text-(--color-text-primary)">Kind</label>
          <select id={`${id}-kind`} className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as LocationKindValue)}>
            {LOCATION_KIND_OPTIONS.filter((k) => kinds.includes(k.value)).map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </div>
      )}
      <Field id={`${id}-name`} label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus
        placeholder={PLACEHOLDER[kind] ?? "e.g. Shelf A"} />
      <Field id={`${id}-children`} label={`${childWord === "drawer" ? "Drawers" : "Sections"}`} type="number" inputMode="numeric"
        min={0} max={MAX_CHILDREN} value={children} onChange={(e) => setChildren(e.target.value)} className="max-w-40"
        hint={`Named ${childWord === "drawer" ? "Drawer" : "Section"} 1, 2, 3… — rename them any time. 0 for none.`} />
      {kind === "TOOLBOX" && (
        <label className="flex items-start gap-3 text-sm text-(--color-text-primary)">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-(--color-primary)" checked={topTray} onChange={(e) => setTopTray(e.target.checked)} />
          <span>A top tray too <span className="block text-small text-(--color-text-secondary)">Listed before Drawer 1.</span></span>
        </label>
      )}
      <label className="flex items-start gap-3 text-sm text-(--color-text-primary)">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-(--color-primary)" checked={travels}
          onChange={(e) => { setTravels(e.target.checked); setTravelsTouched(true); }} />
        <span>
          Goes to competitions
          <span className="block text-small text-(--color-text-secondary)">It shows on the Packing tab, and what&apos;s in it gets packed.</span>
        </span>
      </label>
      {error && <p role="alert" className={errorBox}>{error}</p>}
      <DialogFooter className="justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="submit" isLoading={pending} disabled={!name.trim()}>Add</Button>
      </DialogFooter>
    </form>
  );
}
