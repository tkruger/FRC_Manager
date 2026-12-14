"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { usePageAction } from "@/components/page-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { createLocationAction } from "@/app/actions/tool-locations";
import { MAX_CHILDREN, TRAVEL_KINDS, childKindFor, locationHref, locationKindLabel, type LocationKindValue } from "@/lib/locations";

const KIND_CHOICES = TRAVEL_KINDS.map((k) => ({ value: k, label: locationKindLabel(k) }));

/** How many drawers or sections a new one starts with */
const DEFAULT_CHILDREN: Partial<Record<LocationKindValue, number>> = { TOOLBOX: 5 };

/**
 * "+ Toolbox" / "+ Tote" on the Packing tab: name it, say how many drawers (or sections) it has,
 * and go straight to its page to fill it. It travels to competitions. Opened by the page actions
 * "packing:new-toolbox" and "packing:new-tote".
 */
export function NewContainerDialog() {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<LocationKindValue>("TOOLBOX");
  usePageAction("packing:new-toolbox", () => { setKind("TOOLBOX"); setOpen(true); });
  usePageAction("packing:new-tote", () => { setKind("TOTE"); setOpen(true); });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={`New ${locationKindLabel(kind).toLowerCase()}`}
        description="It goes to competitions and shows on the Packing tab. Each drawer or section gets its own code to scan.">
        {/* Drawn only while open, so each time starts fresh */}
        {open && <NewContainerForm key={kind} idBase={id} initialKind={kind} onDone={(newId) => {
          setOpen(false);
          router.push(locationHref({ id: newId, travels: true }));
        }} />}
      </DialogContent>
    </Dialog>
  );
}

function NewContainerForm({ idBase, initialKind, onDone }: { idBase: string; initialKind: LocationKindValue; onDone: (id: string) => void }) {
  const [kind, setKind]         = useState<LocationKindValue>(initialKind);
  const [name, setName]         = useState("");
  const [children, setChildren] = useState(String(DEFAULT_CHILDREN[initialKind] ?? 0));
  const [topTray, setTopTray]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [isPending, start]      = useTransition();

  const drawers = childKindFor(kind) === "DRAWER";
  const n = Number(children);
  const countOk = children.trim() === "" || (Number.isInteger(n) && n >= 0 && n <= MAX_CHILDREN);

  function changeKind(k: LocationKindValue) {
    setKind(k);
    // Keep what they typed, unless it's still the old default
    if (children === String(DEFAULT_CHILDREN[kind] ?? 0)) setChildren(String(DEFAULT_CHILDREN[k] ?? 0));
    if (k !== "TOOLBOX") setTopTray(false);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await createLocationAction({ name, kind, travels: true, children: Number(children) || 0, topTray: kind === "TOOLBOX" && topTray });
      if (!res.success) { setError(res.error); return; }
      toast.success(res.message ?? "Added.");
      if (res.id) onDone(res.id);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field id={`${idBase}-name`} label="Name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
        placeholder={kind === "TOOLBOX" ? "e.g. Red toolbox" : kind === "TOTE" ? "e.g. Tote 2" : kind === "CART" ? "e.g. Battery cart" : "e.g. Pit case"} />
      <Select id={`${idBase}-kind`} label="Kind" options={KIND_CHOICES} value={kind} onChange={(e) => changeKind(e.target.value as LocationKindValue)} />
      <Field id={`${idBase}-children`} label={drawers ? "Drawers" : "Sections (optional)"} type="number" inputMode="numeric" min={0} max={MAX_CHILDREN}
        value={children} onChange={(e) => setChildren(e.target.value)}
        error={countOk ? undefined : `Pick 0 to ${MAX_CHILDREN}.`}
        hint={drawers ? "Named Drawer 1, Drawer 2… Rename them later." : "Split it into Section 1, Section 2… if that helps find things. Most totes don't need any."} />
      {kind === "TOOLBOX" && (
        <label className="flex items-center gap-2 text-sm text-(--color-text-primary)">
          <input type="checkbox" checked={topTray} onChange={(e) => setTopTray(e.target.checked)} className="h-4 w-4" />
          It has a top tray (above Drawer 1)
        </label>
      )}
      {error && <p role="alert" className="text-small text-(--color-danger)">{error}</p>}
      <DialogFooter className="justify-end">
        <Button type="submit" disabled={!name.trim() || !countOk} isLoading={isPending}>
          Add {locationKindLabel(kind).toLowerCase()}
        </Button>
      </DialogFooter>
    </form>
  );
}
