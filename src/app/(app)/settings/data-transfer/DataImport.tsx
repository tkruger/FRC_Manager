"use client";

// Importing a data transfer zip: read it here (it can be far bigger than one request may be),
// show what would be added, then upload the photos the new things need a few at a time and add
// everything in one go. Only adds — nothing already on the site changes.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { gzipSync, strFromU8, strToU8, unzipSync } from "fflate";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  COUNT_LABELS, DATA_FILE, FORMAT, MAX_PHOTO_BYTES,
  type ImportCounts, type ImportPlanSummary, type TransferData,
} from "@/lib/data-transfer/format";
import type { TransferDataV1 } from "@/lib/data-transfer/format-v1";

/** The zip as the page reads it: the server checks it (and turns a version 1 zip into the current layout) */
type ZipData = TransferData | TransferDataV1;

/** Photos per upload request: kept well under the 4.5 MB a request may be */
const BATCH_BYTES = 3_500_000;
const BATCH_FILES = 40;

type State =
  | { step: "idle" }
  | { step: "reading" }
  | { step: "planned"; file: File; data: ZipData; summary: ImportPlanSummary }
  | { step: "importing"; done: number; total: number; label: string }
  | { step: "done"; summary: ImportPlanSummary; photosMissing: number; photosRefused: number };

async function post(url: string, body: BodyInit, json = true) {
  const res = await fetch(url, { method: "POST", body, ...(json ? { headers: { "Content-Type": "application/octet-stream" } } : {}) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `The server said ${res.status}.`);
  return out;
}
const sendData = (body: object) => post("/api/admin/data-transfer/import", gzipSync(strToU8(JSON.stringify(body))) as BodyInit);

/** The export: the browser saves the zip as it streams in (the page stays where it is) */
export function DownloadZip() {
  return (
    <Button size="sm" onClick={() => {
      const a = document.createElement("a");
      a.href = "/api/admin/data-transfer/export";
      a.download = "";
      a.click();
    }}>
      Download zip
    </Button>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function DataImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ step: "idle" });

  async function choose(file: File) {
    setState({ step: "reading" });
    try {
      const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === DATA_FILE });
      if (!files[DATA_FILE]) throw new Error("That zip has no data.json — choose a zip downloaded from Data transfer.");
      const data = JSON.parse(strFromU8(files[DATA_FILE])) as ZipData;
      if (data?.format !== FORMAT) throw new Error("That isn't an FRC Manager data zip.");
      const { summary } = await sendData({ step: "plan", data });
      setState({ step: "planned", file, data, summary });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't read that zip.");
      setState({ step: "idle" });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function run(file: File, data: ZipData, summary: ImportPlanSummary) {
    const total = summary.photoKeys.length;
    setState({ step: "importing", done: 0, total, label: "Uploading photos" });
    try {
      // The photos the new things show
      const want = new Set(summary.photoKeys);
      const entries = data.photos.filter((p) => want.has(p.key));
      const names = new Set(entries.flatMap((p) => (p.thumb ? [p.file, p.thumb] : [p.file])));
      const files = names.size ? unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => names.has(f.name) }) : {};

      const batches: { key: string; photo: Uint8Array; thumb: Uint8Array | null }[][] = [];
      let batch: (typeof batches)[number] = [];
      let bytes = 0;
      for (const p of entries) {
        const photo = files[p.file];
        if (!photo || photo.length > MAX_PHOTO_BYTES) continue;
        const thumb = p.thumb ? files[p.thumb] ?? null : null;
        const size = photo.length + (thumb?.length ?? 0);
        if (batch.length && (bytes + size > BATCH_BYTES || batch.length >= BATCH_FILES)) { batches.push(batch); batch = []; bytes = 0; }
        batch.push({ key: p.key, photo, thumb });
        bytes += size;
      }
      if (batch.length) batches.push(batch);

      const urls: Record<string, string> = {};
      let done = 0;
      let refused = 0;
      // Two uploads at a time; if one fails, the other stops too
      const queue = [...batches];
      let failed = false;
      const worker = async () => {
        for (let b = queue.shift(); b && !failed; b = queue.shift()) {
          const form = new FormData();
          for (const p of b) {
            form.append(`photo:${p.key}`, new Blob([p.photo as BlobPart]), p.key);
            if (p.thumb) form.append(`thumb:${p.key}`, new Blob([p.thumb as BlobPart]), `${p.key}.thumb.jpg`);
          }
          let out;
          try {
            out = await post("/api/admin/data-transfer/photos", form, false);
          } catch (e) {
            failed = true;
            throw e;
          }
          if (failed) return;
          Object.assign(urls, out.urls);
          refused += out.rejected?.length ?? 0;
          done += b.length;
          setState({ step: "importing", done, total, label: "Uploading photos" });
        }
      };
      await Promise.all([worker(), worker()]);

      setState({ step: "importing", done, total, label: "Adding everything" });
      const { summary: added } = await sendData({ step: "commit", data, photos: urls });
      setState({ step: "done", summary: added, photosRefused: refused, photosMissing: Math.max(0, total - Object.keys(urls).length - refused) });
      toast.success("Imported.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The import failed.");
      setState({ step: "planned", file, data, summary });
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-small text-(--color-text-secondary)">
        Choose a zip downloaded from this page on the real site. Importing only adds what this site doesn&apos;t have yet — tools by asset
        tag, locations by name or LOC code, inventory by stock tag, tool groups by name. Nothing already here is changed or deleted.
      </p>

      <input ref={input} type="file" accept=".zip,application/zip" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); }} />

      {(state.step === "idle" || state.step === "reading" || state.step === "done") && (
        <Button size="sm" variant={state.step === "done" ? "outline" : "primary"} isLoading={state.step === "reading"} onClick={() => input.current?.click()}>
          {state.step === "done" ? "Import another zip" : "Choose zip…"}
        </Button>
      )}

      {state.step === "planned" && (
        <div className="space-y-3">
          <p className="text-small">
            <span className="font-semibold">{state.file.name}</span>
            {" · "}team {state.data.team.number}, exported {new Date(state.data.exportedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
            {state.data.season && <> · inventory from {state.data.season.name}</>}
          </p>
          <CountsTable summary={state.summary} addLabel="Will add" />
          {state.summary.photoKeys.length > 0 && (
            <p className="text-small text-(--color-text-secondary)">{plural(state.summary.photoKeys.length, "photo", "photos")} will be uploaded with them.</p>
          )}
          <Notes notes={state.summary.notes} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!Object.values(state.summary.add).some(Boolean)} onClick={() => run(state.file, state.data, state.summary)}>
              Add to this site
            </Button>
            <Button size="sm" variant="outline" onClick={() => setState({ step: "idle" })}>Cancel</Button>
          </div>
          {!Object.values(state.summary.add).some(Boolean) && (
            <p className="text-small text-(--color-text-secondary)">This site already has everything in the zip.</p>
          )}
        </div>
      )}

      {state.step === "importing" && (
        <div className="space-y-1.5" role="status">
          <p className="text-small">
            {state.label}{state.label === "Uploading photos" && state.total > 0 ? ` (${state.done} of ${state.total})` : "…"} — keep this page open.
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-(--color-surface-overlay)">
            <div className="h-full bg-(--color-primary) transition-[width]"
              style={{ width: `${state.total ? Math.round((state.done / state.total) * 100) : 100}%` }} />
          </div>
        </div>
      )}

      {state.step === "done" && (
        <div className="space-y-2">
          <CountsTable summary={state.summary} addLabel="Added" />
          {state.photosMissing > 0 && (
            <p className="text-small text-(--color-text-secondary)">
              {plural(state.photosMissing, "photo wasn't", "photos weren't")} in the zip, so {state.photosMissing === 1 ? "the thing showing it has" : "the things showing them have"} no photo.
            </p>
          )}
          {state.photosRefused > 0 && (
            <p className="text-small text-(--color-text-secondary)">
              {plural(state.photosRefused, "photo wasn't", "photos weren't")} a picture this site takes (too large, or not a JPEG, PNG or WebP), so {state.photosRefused === 1 ? "the thing showing it has" : "the things showing them have"} no photo.
            </p>
          )}
          <Notes notes={state.summary.notes} />
        </div>
      )}
    </div>
  );
}

function CountsTable({ summary, addLabel }: { summary: ImportPlanSummary; addLabel: string }) {
  const keys = Object.keys(COUNT_LABELS) as (keyof ImportCounts)[];
  return (
    <table className="w-full text-small">
      <thead>
        <tr className="text-left text-(--color-text-secondary)">
          <th className="py-1 font-medium" scope="col">What</th>
          <th className="py-1 text-right font-medium" scope="col">{addLabel}</th>
          <th className="py-1 text-right font-medium" scope="col">Already here</th>
        </tr>
      </thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k} className="border-t border-(--color-border)">
            <td className="py-1">{COUNT_LABELS[k]}</td>
            <td className="py-1 text-right font-semibold tabular-nums">{summary.add[k]}</td>
            <td className="py-1 text-right tabular-nums text-(--color-text-secondary)">{summary.skip[k]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-small text-(--color-text-secondary)">
      {notes.map((n) => <li key={n}>{n}</li>)}
    </ul>
  );
}
