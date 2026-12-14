"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarcodeScanner } from "@/components/ui/BarcodeScanner";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { checkoutToolAction, checkinToolAction } from "@/app/actions/tools";
import { moveToolToLocationAction } from "@/app/actions/tool-locations";
import { unitCount } from "@/lib/tools/folders";
import { useViewOnly } from "@/components/access/ViewOnly";
import { ZoomablePhoto } from "@/components/ui/PhotoViewer";

interface ScannedTool {
  kind: "tool";
  id: string;
  /** The tool group (Cordless drill) */
  name: string;
  groupId: string;
  /** The group's folder (Power tools) and sub-category */
  folder: string;
  subcategory: string | null;
  /** The tool's own photo, else its group's */
  image: string | null;
  /** Set when the group needs a certification to check out */
  certificationName: string | null;
  assetTag: string | null;
  condition: string;
  /** Where it lives: the location's full name (Red toolbox › Drawer 2), or typed text */
  homeLocation: string | null;
  /** That location's page, when it's one of the team's */
  homeHref: string | null;
  /** One physical tool: free to check out or not */
  available: boolean;
  checkouts: { id: string; user: { name: string } }[];
}

interface ScannedGroup { id: string; name: string; folder: string; tools: { id: string; assetTag: string | null }[] }

interface ScannedLocation {
  kind: "location";
  id: string;
  /** In full: Red toolbox › Drawer 2 */
  name: string;
  code: string;
  /** Toolbox, Drawer, Shelf… */
  kindLabel: string;
  /** It (or the toolbox it's in) goes to competitions */
  travels: boolean;
  /** Its page (a drawer: its toolbox's page, at the drawer) */
  href: string;
  /** The tools that live here, by tool group: the place itself (name null), then each of its
   *  drawers or sections in order */
  sections: { id: string; name: string | null; code: string; groups: ScannedGroup[] }[];
}

/** Inventory stock (INV-0001): opens the item */
interface ScannedInventory { kind: "inventory"; id: string; name: string; stockTag: string | null }

type Scanned = ScannedTool | ScannedLocation | ScannedInventory;

export interface LocationOption { id: string; name: string; code: string }

const CONDITION_OPTIONS = [
  { value: "EXCELLENT",    label: "Excellent — like new" },
  { value: "GOOD",         label: "Good — minor wear" },
  { value: "FAIR",         label: "Fair — noticeable wear" },
  { value: "NEEDS_REPAIR", label: "Needs repair" },
];

/**
 * What the camera is for right now:
 *  any      — first scan: a tool (check out / in, move) or a location
 *  where    — the next scan says where the scanned tool is going
 *  putAway  — keep scanning tools into a location
 */
type Mode = { kind: "any" } | { kind: "where"; tool: ScannedTool } | { kind: "putAway"; location: ScannedLocation };

async function lookup(code: string): Promise<Scanned | { error: string }> {
  try {
    const res = await fetch(`/api/tools/scan?code=${encodeURIComponent(code)}`);
    const data = await res.json();
    if (!res.ok) return { error: data.error ?? "Not found." };
    return data as Scanned;
  } catch {
    return { error: "Network error — check your connection." };
  }
}

export function ScanClient({ locations }: { locations: LocationOption[] }) {
  const router = useRouter();
  const [mode, setMode]             = useState<Mode | null>({ kind: "any" });
  const [found, setFound]           = useState<Scanned | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionDone, setActionDone]   = useState<string | null>(null);
  const [checkinId, setCheckinId]     = useState<string | null>(null);
  const [returnCondition, setReturnCondition] = useState("GOOD");
  const [moveTo, setMoveTo]           = useState("");
  const [putAwayLog, setPutAwayLog]   = useState<{ text: string; ok: boolean }[]>([]);
  const [isPending, startTransition]  = useTransition();
  const viewOnly = useViewOnly();

  const tool = found?.kind === "tool" ? found : null;
  const location = found?.kind === "location" ? found : null;

  async function handleScan(code: string) {
    const current = mode;
    if (current?.kind === "putAway") return putAwayScan(current.location, code);
    setMode(null);
    setLookupError(null);
    const data = await lookup(code);
    if ("error" in data) { setLookupError(data.error); return; }

    if (current?.kind === "where") {
      if (data.kind !== "location") { setLookupError(`That's ${data.kind === "tool" ? "a tool" : "inventory"} (${data.name}). Scan a location barcode to say where ${current.tool.name} is going.`); setFound(current.tool); return; }
      return move(current.tool, data.id, data.name);
    }
    // Inventory label: straight to the item
    if (data.kind === "inventory") { router.push(`/inventory/${data.id}`); return; }
    setFound(data);
  }

  async function putAwayScan(loc: ScannedLocation, code: string) {
    const data = await lookup(code);
    if ("error" in data) { setPutAwayLog((l) => [{ text: data.error, ok: false }, ...l]); return; }
    // Another location: keep going, putting tools there instead
    if (data.kind === "location") {
      if (data.id !== loc.id) {
        setMode({ kind: "putAway", location: data });
        setPutAwayLog((l) => [{ text: `Now putting tools in ${data.name}.`, ok: true }, ...l]);
      }
      return;
    }
    if (data.kind !== "tool") { setPutAwayLog((l) => [{ text: `${data.name} is inventory — scan tools to put in ${loc.name}.`, ok: false }, ...l]); return; }
    const res = await moveToolToLocationAction(data.id, loc.id);
    setPutAwayLog((l) => [{ text: res.success ? res.message ?? "Moved." : res.error, ok: res.success }, ...l]);
  }

  function move(t: ScannedTool, locationId: string, locationName: string) {
    setActionError(null);
    startTransition(async () => {
      const res = await moveToolToLocationAction(t.id, locationId);
      if (res.success) setActionDone(`✓ ${t.name}${t.assetTag ? ` ${t.assetTag}` : ""} is now in ${locationName}.`);
      else { setFound(t); setActionError(res.error); }
    });
  }

  function handleCheckout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tool) return;
    setActionError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await checkoutToolAction(tool.id, fd);
      if (result.success) setActionDone(`✓ ${tool.name}${tool.assetTag ? ` ${tool.assetTag}` : ""} checked out.`);
      else setActionError(result.error ?? "Checkout failed.");
    });
  }

  function handleCheckin() {
    if (!checkinId) return;
    setActionError(null);
    startTransition(async () => {
      const result = await checkinToolAction(checkinId, returnCondition);
      if (result.success) setActionDone(`✓ Tool returned successfully.`);
      else setActionError("Check-in failed.");
    });
  }

  function reset() {
    setFound(null);
    setLookupError(null);
    setActionError(null);
    setActionDone(null);
    setCheckinId(null);
    setMoveTo("");
    setPutAwayLog([]);
    setMode({ kind: "any" });
  }

  // ── Done screen ──────────────────────────────────────────────────────────
  if (actionDone) {
    return (
      <div className="card text-center space-y-4">
        <div className="text-4xl">✅</div>
        <p className="text-body font-medium text-(--color-text-primary)">{actionDone}</p>
        <div className="flex gap-3 justify-center">
          <Button onClick={reset}>Scan another</Button>
          <Button variant="outline" onClick={() => router.push("/tools")}>Done</Button>
        </div>
      </div>
    );
  }

  // ── Putting tools away into one location ────────────────────────────────
  if (mode?.kind === "putAway") {
    return (
      <div className="space-y-4">
        <div className="card">
          <p className="text-small text-(--color-text-secondary)">Putting tools in</p>
          <p className="text-h3 break-words text-(--color-text-primary)">{mode.location.name}</p>
          <p className="text-mono text-small text-(--color-text-secondary)">{mode.location.code}</p>
          <p className="mt-1 text-small text-(--color-text-secondary)">Scan each tool. Scan another location&apos;s code to put tools there instead.</p>
        </div>
        <BarcodeScanner continuous onScan={handleScan} onClose={reset} closeLabel="Done" />
        {putAwayLog.length > 0 && (
          <ul className="card space-y-1.5" aria-live="polite">
            {putAwayLog.map((l, i) => (
              <li key={i} className={`text-sm ${l.ok ? "text-(--color-success)" : "text-(--color-danger)"}`}>{l.ok ? "✓ " : ""}{l.text}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // ── Scanner view ─────────────────────────────────────────────────────────
  if (mode) {
    return (
      <div className="space-y-4">
        {mode.kind === "where" && (
          <div className="card">
            <p className="text-small text-(--color-text-secondary)">Scan the location barcode for where this is going</p>
            <p className="text-h3 text-(--color-text-primary)">{mode.tool.name} {mode.tool.assetTag && <span className="text-mono text-(--color-text-secondary)">{mode.tool.assetTag}</span>}</p>
          </div>
        )}
        <BarcodeScanner
          onScan={handleScan}
          onClose={() => (mode.kind === "where" ? (setFound(mode.tool), setMode(null)) : router.push("/tools"))}
        />
        {mode.kind === "any" && (
          <p className="text-center text-small text-(--color-text-secondary)">
            Scan a tool to check it out, return it or move it — or a location to put tools there.
            <br />
            <Link href="/tools" className="text-(--color-secondary) hover:underline">Browse all tools instead →</Link>
          </p>
        )}
      </div>
    );
  }

  // ── Lookup error ─────────────────────────────────────────────────────────
  if (lookupError && !found) {
    return (
      <div className="card space-y-4">
        <div className="rounded-md bg-(--color-danger)/10 border border-(--color-danger)/20 px-4 py-3 text-sm text-(--color-danger)">
          {lookupError}
        </div>
        <Button onClick={reset} className="w-full">Try again</Button>
      </div>
    );
  }

  // ── Location found ───────────────────────────────────────────────────────
  if (location) {
    const drawers = location.sections.some((sec) => sec.name);
    const total = location.sections.reduce((n, sec) => n + sec.groups.reduce((m, g) => m + g.tools.length, 0), 0);
    return (
      <div className="space-y-4">
        <div className="card space-y-3">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-small text-(--color-text-secondary)">
              {location.kindLabel}
              {location.travels && <Badge variant="info">Travels</Badge>}
            </p>
            <p className="text-h3 break-words text-(--color-text-primary)">{location.name}</p>
            <p className="text-mono text-small text-(--color-text-secondary)">{location.code}</p>
            <Link href={location.href} className="mt-1 inline-block text-small text-(--color-secondary) hover:underline">
              Open its page →
            </Link>
          </div>
          {total === 0 ? (
            <p className="text-small text-(--color-text-secondary)">No tools live here yet.</p>
          ) : (
            <div className="space-y-3 border-t border-(--color-border) pt-3">
              {location.sections.map((sec) => (
                <section key={sec.id} aria-label={sec.name ?? location.name} className="space-y-1">
                  {drawers && (
                    <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold text-(--color-text-primary)">
                      <span className="min-w-0 break-words">{sec.name ?? `In the ${location.kindLabel.toLowerCase()}`}</span>
                      <span className="shrink-0 font-mono text-xs font-normal text-(--color-text-secondary)">{sec.code}</span>
                    </h3>
                  )}
                  {sec.groups.length === 0 ? (
                    <p className="text-small text-(--color-text-secondary)">Empty</p>
                  ) : (
                    <ScannedGroups groups={sec.groups} />
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
        <Button className="w-full" onClick={() => { setPutAwayLog([]); setMode({ kind: "putAway", location }); }}>
          Scan tools to put here
        </Button>
        <Button variant="outline" onClick={reset} className="w-full">Scan something else</Button>
      </div>
    );
  }

  // ── Tool found — choose action ───────────────────────────────────────────
  if (tool) {
    return (
      <div className="space-y-4">
        {/* Tool summary */}
        <div className="card space-y-2">
          <div className="flex items-start gap-3">
            {tool.image && (
              <ZoomablePhoto src={tool.image} alt={tool.name} thumb className="h-16 w-16 shrink-0 rounded-md border border-(--color-border)" imgClassName="h-full w-full object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-small text-(--color-text-secondary)">{[tool.folder, tool.subcategory].filter(Boolean).join(" › ")}</p>
              <p className="text-h3 text-(--color-text-primary)"><Link href={`/tools/groups/${tool.groupId}`} className="hover:text-(--color-primary)">{tool.name}</Link></p>
              {tool.assetTag && <p className="text-mono text-(--color-text-secondary)">{tool.assetTag}</p>}
              {tool.homeLocation && (
                <p className="break-words text-small text-(--color-text-secondary)">
                  Lives in {tool.homeHref
                    ? <Link href={tool.homeHref} className="text-(--color-secondary) hover:underline">{tool.homeLocation}</Link>
                    : tool.homeLocation}
                </p>
              )}
            </div>
            <Badge variant={tool.available ? "success" : "danger"}>
              {tool.available ? "Available" : tool.checkouts.length ? "Checked out" : "Unavailable"}
            </Badge>
          </div>
          {tool.certificationName && (
            <p className="text-small text-(--color-warning)">Needs {tool.certificationName} certification to check out.</p>
          )}
          <Link href={`/tools/${tool.id}`} className="inline-block text-small text-(--color-secondary) hover:underline">Open this tool →</Link>
        </div>

        {(actionError || lookupError) && (
          <div className="rounded-md bg-(--color-danger)/10 border border-(--color-danger)/20 px-4 py-3 text-sm text-(--color-danger)">
            {actionError ?? lookupError}
          </div>
        )}

        {/* Check out */}
        {tool.available && !checkinId && !viewOnly && (
          <div className="card space-y-3">
            <p className="text-h3 text-(--color-text-primary)">Check out</p>
            <form onSubmit={handleCheckout} className="space-y-3">
              <Field
                label="Return by"
                name="expectedReturn"
                type="date"
                required
                defaultValue={new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]}
              />
              <Field label="Intended use" name="intendedUse" placeholder="What will you use it for?" />
              <Button type="submit" className="w-full" isLoading={isPending}>
                Check out {tool.name}
              </Button>
            </form>
          </div>
        )}

        {/* Check in — show each active checkout */}
        {tool.checkouts.length > 0 && !viewOnly && (
          <div className="card space-y-3">
            <p className="text-h3 text-(--color-text-primary)">Check in</p>
            <div className="space-y-2">
              {tool.checkouts.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCheckinId(c.id)}
                  className={`w-full text-left rounded-md border px-4 py-3 transition-colors ${
                    checkinId === c.id
                      ? "border-(--color-primary) bg-(--color-primary)/8"
                      : "border-(--color-border) hover:border-(--color-primary)/50"
                  }`}
                >
                  <p className="text-sm font-medium text-(--color-text-primary)">
                    Checked out by {c.user.name}
                  </p>
                  <p className="text-small text-(--color-text-secondary)">Tap to return it</p>
                </button>
              ))}
            </div>

            {checkinId && (
              <div className="space-y-3 pt-2 border-t border-(--color-border)">
                <Select
                  label="Return condition"
                  options={CONDITION_OPTIONS}
                  value={returnCondition}
                  onChange={(e) => setReturnCondition(e.target.value)}
                />
                <Button className="w-full" onClick={handleCheckin} isLoading={isPending}>
                  Confirm return
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Move — scan where it's going, or pick */}
        {locations.length > 0 && (
          <div className="card space-y-3">
            <p className="text-h3 text-(--color-text-primary)">Move it</p>
            <Button variant="secondary" className="w-full" onClick={() => { setLookupError(null); setMode({ kind: "where", tool }); }}>
              Scan where it&apos;s going
            </Button>
            <div className="flex gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  aria-label="Location"
                  options={[{ value: "", label: "…or pick a location" }, ...locations.map((l) => ({ value: l.id, label: l.name }))]}
                  value={moveTo}
                  onChange={(e) => setMoveTo(e.target.value)}
                />
              </div>
              <Button
                variant="outline"
                disabled={!moveTo}
                isLoading={isPending && !!moveTo}
                onClick={() => { const l = locations.find((x) => x.id === moveTo); if (l) move(tool, l.id, l.name); }}
              >
                Move
              </Button>
            </div>
          </div>
        )}

        <Button variant="outline" onClick={reset} className="w-full">
          Scan something else
        </Button>
      </div>
    );
  }

  return null;
}

/** Tool groups that live in one place, each with its tools' tags */
function ScannedGroups({ groups }: { groups: ScannedGroup[] }) {
  return (
    <ul className="divide-y divide-(--color-border)">
      {groups.map((g) => (
        <li key={g.id} className="py-2 space-y-1">
          <div className="flex items-baseline justify-between gap-3">
            <Link href={`/tools/groups/${g.id}`} className="min-w-0 truncate text-sm font-medium text-(--color-text-primary) hover:text-(--color-primary)">
              {g.name}
            </Link>
            <span className="shrink-0 text-small text-(--color-text-secondary)">{unitCount(g.tools.length)}</span>
          </div>
          <p className="break-words text-small text-(--color-text-secondary)">
            {g.folder}
            {g.tools.some((t) => t.assetTag) && <> · <span className="font-mono text-xs">{g.tools.map((t) => t.assetTag ?? "no tag").join(", ")}</span></>}
          </p>
        </li>
      ))}
    </ul>
  );
}
