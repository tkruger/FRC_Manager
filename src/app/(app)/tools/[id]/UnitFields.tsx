"use client";

import { useEffect, useId, useState } from "react";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONDITION_OPTS, NEW_CONDITION_OPTS, SPACE_OPTS } from "./unit-labels";
import { homeLocationOptionsAction } from "./home-options";

export interface UnitValues {
  assetTag: string | null;
  serialNumber: string | null;
  manufacturer: string | null;
  model: string | null;
  homeLocation: string | null;
  space: string;
  condition: string;
  notes: string | null;
}

/**
 * What each tool (unit) has of its own: tag, condition, where it lives, make and model, serial,
 * notes. `adding` also asks how many and explains the tag numbering. Where it lives suggests the
 * team's locations (a typed one that matches is linked to it when saved).
 */
export function UnitFields({ unit, adding = false }: { unit?: UnitValues; adding?: boolean }) {
  const id = useId();
  const [homes, setHomes] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    homeLocationOptionsAction().then((list) => { if (live) setHomes(list); }, () => {});
    return () => { live = false; };
  }, []);
  return (
    <div className="space-y-4">
      {adding ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-count`} label="How many" name="count" type="number" inputMode="numeric" min="1" max="50" defaultValue={1}
            hint="Each one gets its own tag and QR code" />
          <Field id={`${id}-tag`} label="Asset tag" name="assetTag" maxLength={40} placeholder="Next TOOL number"
            hint="Blank: the next TOOL number. With several, -1, -2… is added." />
        </div>
      ) : (
        <Field id={`${id}-tag`} label="Asset tag" name="assetTag" maxLength={40} defaultValue={unit?.assetTag ?? ""}
          hint="Unique to this tool. Leave blank to keep its tag." />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select id={`${id}-condition`} label="Condition" name="condition" options={adding ? NEW_CONDITION_OPTS : CONDITION_OPTS}
          defaultValue={unit?.condition ?? "GOOD"} />
        <Select id={`${id}-space`} label="Space" name="space" options={SPACE_OPTS} defaultValue={unit?.space ?? "SHOP_ONLY"} />
      </div>
      <Field id={`${id}-home`} label="Home location" name="homeLocation" maxLength={300} defaultValue={unit?.homeLocation ?? ""}
        placeholder="e.g. Red toolbox › Drawer 2" autoComplete="off" list={homes.length ? `${id}-homes` : undefined}
        hint={homes.length ? "Pick one of the team's locations, or type where it lives" : undefined} />
      {homes.length > 0 && (
        <datalist id={`${id}-homes`}>
          {homes.map((h) => <option key={h} value={h} />)}
        </datalist>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-make`} label="Manufacturer" name="manufacturer" maxLength={300} defaultValue={unit?.manufacturer ?? ""} placeholder="e.g. DeWalt" />
        <Field id={`${id}-model`} label="Model" name="model" maxLength={300} defaultValue={unit?.model ?? ""} placeholder="e.g. DCD791D2" />
      </div>
      <Field id={`${id}-serial`} label="Serial number" name="serialNumber" maxLength={300} defaultValue={unit?.serialNumber ?? ""}
        placeholder="Optional" />
      <Textarea id={`${id}-notes`} label="Notes" name="notes" rows={2} maxLength={5000} defaultValue={unit?.notes ?? ""}
        placeholder={adding ? "Quirks, missing parts…" : "Quirks, missing parts, repairs…"} />
    </div>
  );
}
