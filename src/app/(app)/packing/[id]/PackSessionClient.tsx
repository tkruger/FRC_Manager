"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { BarcodeScanner } from "@/components/ui/BarcodeScanner";
import { PageTitle } from "@/components/PageHeader";
import { computePacking, LOOSE, PACK_LINE_KIND_LABELS } from "@/lib/packing";
import { PATH_SEP, locationKindLabel } from "@/lib/locations";
import { CONDITION_BADGE } from "@/app/(app)/tools/tool-helpers";
import { conditionLabel } from "@/app/(app)/tools/[id]/unit-labels";
import { KindIcon } from "../ContainerBoard";
import { PackChecklist, buildChecklist } from "@/components/packing/PackChecklist";
import { printPage } from "@/lib/print-client";
import {
  packScanAction, packToolAction, tickPackItemAction, setPackEntryLocationAction, packAllHereAction,
  unpackEntryAction, finishPackingAction, deletePackSessionAction,
} from "@/app/actions/packing";

/** A location: a container (parentId null) or one of its drawers/sections */
export interface SessionLocation { id: string; name: string; code: string; kind: string; parentId: string | null; travels: boolean; sortOrder: number }
/** A pack list line */
export interface SessionLine {
  id: string;
  kind: string;
  toolGroupId: string | null;
  toolId: string | null;
  /** null: loose */
  locationId: string | null;
  quantity: number;
  title: string;
  notes: string | null;
  /** TOOL: the tool has been retired */
  toolRetired: boolean;
  /** PART_BOX: "Fasteners › Bolts & screws" */
  usuallyHolds: string | null;
}
/** A tool that lives somewhere (its home). `name` is its group's. */
export interface SessionHomeTool { id: string; groupId: string; homeLocationId: string | null; name: string; assetTag: string | null; condition: string }
/** Something packed: a tool (scanned or picked), or a line ticked or counted by hand */
export interface SessionEntry {
  id: string;
  itemId: string | null;
  toolId: string | null;
  toolGroupId: string | null;
  count: number | null;
  locationId: string | null;
  tool: { name: string; assetTag: string | null } | null;
  packedBy: string | null;
}
/** Any tool in use, for packing one without scanning it */
export interface SessionTool { id: string; groupId: string; name: string; assetTag: string | null }

interface Props {
  sessionId: string;
  title: string;
  subtitle: string;
  competitionId: string;
  finished: boolean;
  manager: boolean;
  locations: SessionLocation[];
  lines: SessionLine[];
  homeTools: SessionHomeTool[];
  entries: SessionEntry[];
  tools: SessionTool[];
}

type LogLine = { text: string; tone: "ok" | "info" | "error" };

const selectCls = "h-11 w-full rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-3 text-sm focus:outline-none focus:ring-2 focus:ring-(--color-primary)/40 disabled:opacity-50";
const smallSelectCls = "h-9 max-w-full rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-2 text-sm focus:outline-none focus:ring-2 focus:ring-(--color-primary)/40";

const anchor = (id: string) => `pk-${id}`;
const toolLabel = (t: { name: string; assetTag: string | null }) => `${t.name}${t.assetTag ? ` ${t.assetTag}` : ""}`;

function Progress({ have, need, className = "" }: { have: number; need: number; className?: string }) {
  const done = need > 0 && have >= need;
  return <Badge variant={done ? "success" : have ? "warning" : "neutral"} className={className}>{have}/{need}</Badge>;
}

export function PackSessionClient({ sessionId, title, subtitle, competitionId, finished, manager, locations, lines, homeTools, entries, tools }: Props) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [into, setInto]         = useState<string>("");
  const [log, setLog]           = useState<LogLine[]>([]);
  const [last, setLast]         = useState<{ entryId: string; label: string; hasLocation: boolean } | null>(null);
  const [query, setQuery]       = useState("");
  const [error, setError]       = useState<string | null>(null);
  const [isPending, start]      = useTransition();
  const busy = isPending || finished;

  const result = useMemo(() => computePacking(locations, lines, homeTools, entries), [locations, lines, homeTools, entries]);
  const pct = result.needed ? Math.round((result.packed / result.needed) * 100) : 0;

  // ── Where things are ──
  const locById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const containerOf = (id: string | null) => {
    const l = id ? locById.get(id) : undefined;
    return l ? (l.parentId ?? l.id) : null;
  };
  const pathOf = (id: string | null) => {
    if (!id) return "Loose items";
    const l = locById.get(id);
    if (!l) return "a place that's gone";
    const p = l.parentId ? locById.get(l.parentId) : null;
    return p ? `${p.name}${PATH_SEP}${l.name}` : l.name;
  };
  const containers = useMemo(() => locations.filter((l) => !l.parentId && l.travels).sort((a, b) => a.name.localeCompare(b.name)), [locations]);
  const kidsOf = useMemo(() => {
    const m = new Map<string, SessionLocation[]>();
    for (const l of locations) if (l.parentId) m.set(l.parentId, [...(m.get(l.parentId) ?? []), l]);
    for (const list of m.values()) list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    return m;
  }, [locations]);

  // ── What's planned where, and what's packed ──
  const { linesAt, toolsAt, entryByTool, entryByItem, lineTools, extras, packedToolIds } = useMemo(() => {
    const linesAt = new Map<string, SessionLine[]>();
    for (const l of lines) {
      if (!result.lines.has(l.id)) continue; // in a container that doesn't travel
      const k = l.locationId ?? LOOSE;
      linesAt.set(k, [...(linesAt.get(k) ?? []), l]);
    }
    const toolsAt = new Map<string, SessionHomeTool[]>();
    for (const t of homeTools) {
      if (!result.homeTools.has(t.id) || !t.homeLocationId) continue;
      toolsAt.set(t.homeLocationId, [...(toolsAt.get(t.homeLocationId) ?? []), t]);
    }
    const entryByTool = new Map<string, SessionEntry>();
    const entryByItem = new Map<string, SessionEntry>();
    const lineTools = new Map<string, SessionEntry[]>();
    const extras: SessionEntry[] = [];
    for (const e of entries) {
      if (e.toolId) entryByTool.set(e.toolId, e);
      if (e.itemId) entryByItem.set(e.itemId, e);
      const use = result.entries.get(e.id);
      if (use?.kind === "line") lineTools.set(use.lineId, [...(lineTools.get(use.lineId) ?? []), e]);
      if (use?.kind === "extra") extras.push(e);
    }
    return { linesAt, toolsAt, entryByTool, entryByItem, lineTools, extras, packedToolIds: new Set(entryByTool.keys()) };
  }, [lines, homeTools, entries, result]);

  const at = (id: string) => result.byLocation.get(id) ?? { have: 0, need: 0 };

  /** What's still to pack in a place (and its drawers, for a container) */
  function stillToPack(locationId: string): string[] {
    const ids = new Set([locationId, ...(kidsOf.get(locationId) ?? []).map((k) => k.id)]);
    const out: string[] = [];
    for (const id of ids) {
      for (const t of toolsAt.get(id) ?? []) if (!result.homeTools.get(t.id)?.packed) out.push(toolLabel(t));
      for (const l of linesAt.get(id) ?? []) {
        const s = result.lines.get(l.id);
        if (s && s.have < s.need) out.push(s.need > 1 ? `${l.title} (${s.have}/${s.need})` : l.title);
      }
    }
    return out;
  }

  /** The container a tool was planned for, when it was planned for just one ("loose" for loose) */
  function plannedFor(toolId: string): string | null {
    const home = homeTools.find((t) => t.id === toolId && result.homeTools.has(t.id));
    if (home) return containerOf(home.homeLocationId);
    const exact = lines.find((l) => l.kind === "TOOL" && l.toolId === toolId && result.lines.has(l.id));
    if (exact) return exact.locationId ? containerOf(exact.locationId) : LOOSE;
    return null;
  }
  const placeName = (key: string | null) => (key === LOOSE ? "the loose items" : pathOf(key));

  // ── Doing things ──
  function act(p: () => Promise<{ success: boolean; error?: string; message?: string }>, okToast?: boolean) {
    setError(null);
    start(async () => {
      const res = await p();
      if (!res.success) { setError(res.error ?? "Something went wrong."); return; }
      if (okToast && res.message) toast.success(res.message);
    });
  }

  function say(line: LogLine) {
    setLog((l) => [line, ...l].slice(0, 12));
  }

  async function onScan(code: string) {
    const res = await packScanAction(sessionId, code, into || null);
    if (!res.success) { say({ text: res.error, tone: "error" }); return; }

    if (res.kind === "location") {
      setInto(res.location.id);
      // "Scan a tool, then where it's going": the location also applies to the tool just scanned
      if (last && !last.hasLocation) {
        const r = await setPackEntryLocationAction(last.entryId, res.location.id);
        if (r.success) {
          say({ text: `${last.label} → ${res.location.name}`, tone: "ok" });
          setLast({ ...last, hasLocation: true });
        }
      }
      const c = locById.get(res.location.containerId);
      say({ text: c && !c.travels ? `Packing into ${res.location.name} (it isn't set to go to competitions)` : `Packing into ${res.location.name}`, tone: "info" });
      return;
    }

    const label = toolLabel(res.tool);
    setLast({ entryId: res.entryId, label, hasLocation: !!res.location });
    // Packed somewhere other than its plan: it still counts, but say so
    const typed = code.trim().toLowerCase();
    const scanned = tools.find((t) => t.id === code.trim() || (t.assetTag && t.assetTag.toLowerCase() === typed));
    const plan = scanned ? plannedFor(scanned.id) : null;
    const elsewhere = plan && res.location && containerOf(res.location.id) !== plan ? ` (planned for ${placeName(plan)})` : "";
    say({
      text: res.already
        ? res.location ? `${label} already packed, in ${res.location.name}${elsewhere}` : `${label} already packed`
        : `✓ ${label}${res.location ? ` → ${res.location.name}${elsewhere}` : " packed. Scan a toolbox, drawer or tote to say where it went."}`,
      tone: res.already ? "info" : "ok",
    });
  }

  function jumpTo(id: string) {
    document.getElementById(anchor(id))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function stopScanning() {
    setScanning(false);
    router.refresh();
    if (into) setTimeout(() => jumpTo(into), 50);
  }

  // ── Where is it? ──
  const found = (() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const hit = (...s: (string | null | undefined)[]) => s.some((x) => x?.toLowerCase().includes(q));
    const out: { key: string; text: string; where: string; target: string }[] = [];
    const seen = new Set<string>();
    for (const t of homeTools) {
      if (!result.homeTools.has(t.id) || !hit(t.name, t.assetTag)) continue;
      seen.add(t.id);
      const e = entryByTool.get(t.id);
      const moved = e?.locationId && containerOf(e.locationId) !== containerOf(t.homeLocationId);
      out.push({ key: t.id, text: toolLabel(t), where: moved ? `${pathOf(t.homeLocationId)} (packed in ${pathOf(e!.locationId)})` : pathOf(t.homeLocationId), target: t.homeLocationId! });
    }
    for (const l of lines) {
      if (!result.lines.has(l.id) || !hit(l.title, l.notes, l.usuallyHolds)) continue;
      out.push({ key: l.id, text: l.kind !== "TOOL" && l.quantity > 1 ? `${l.quantity} × ${l.title}` : l.title, where: pathOf(l.locationId), target: l.locationId ?? LOOSE });
    }
    // Tools packed under a group line or as extras: where they actually went
    for (const e of entries) {
      if (!e.tool || !e.toolId || seen.has(e.toolId) || !hit(e.tool.name, e.tool.assetTag)) continue;
      const use = result.entries.get(e.id);
      if (use?.kind === "home") continue;
      // Shown under the line it counted toward, or with the extras
      const target = use?.kind === "line" ? (lines.find((l) => l.id === use.lineId)?.locationId ?? LOOSE) : "extras";
      out.push({ key: e.id, text: toolLabel(e.tool), where: e.locationId ? `packed in ${pathOf(e.locationId)}` : "packed, place not said", target });
    }
    return out.slice(0, 15);
  })();
  // Only places shown on this page (containers that go, their drawers, loose items, extras) have a spot to jump to
  const travelsIds = new Set(locations.filter((l) => !l.parentId && l.travels).map((l) => l.id));
  const jumpable = (target: string) => target === LOOSE || target === "extras" || travelsIds.has(containerOf(target) ?? "");

  // ── Rows ──

  /** Where a packed tool went, when that's not where it was planned */
  function wentElsewhere(e: SessionEntry | undefined, plannedLocationId: string | null) {
    if (!e?.locationId) return null;
    const plannedC = plannedLocationId ? containerOf(plannedLocationId) : null;
    if (containerOf(e.locationId) === plannedC) return null;
    return <span className="text-(--color-warning)"> · packed in {pathOf(e.locationId)}</span>;
  }

  function packedByText(e: SessionEntry | undefined) {
    return e?.packedBy ? <span> · by {e.packedBy}</span> : null;
  }

  function toolCheck(toolId: string, label: string, locationId: string | null, retired = false) {
    const e = entryByTool.get(toolId);
    return (
      <input type="checkbox" className="h-5 w-5 shrink-0" checked={!!e} disabled={busy || (retired && !e)} aria-label={`${label} packed`}
        onChange={(ev) => {
          const pack = ev.target.checked;
          act(() => pack ? packToolAction(sessionId, toolId, locationId) : e ? unpackEntryAction(e.id) : Promise.resolve({ success: true }));
        }} />
    );
  }

  function homeToolRow(t: SessionHomeTool) {
    const e = entryByTool.get(t.id);
    const packed = !!result.homeTools.get(t.id)?.packed;
    return (
      <li key={`t-${t.id}`} className="flex items-start gap-3 px-4 py-2.5 break-inside-avoid">
        <span className="pt-0.5">{toolCheck(t.id, toolLabel(t), t.homeLocationId)}</span>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium ${packed ? "text-(--color-text-secondary)" : "text-(--color-text-primary)"}`}>
            <Link href={`/tools/${t.id}`} className="hover:text-(--color-primary) hover:underline">{t.name}</Link>{" "}
            <span className="font-mono text-xs font-semibold text-(--color-secondary)">{t.assetTag ?? "no tag"}</span>
          </p>
          <p className="text-small text-(--color-text-secondary)">
            Lives here{packedByText(e)}{wentElsewhere(e, t.homeLocationId)}
          </p>
        </div>
        {!["GOOD", "EXCELLENT"].includes(t.condition) && (
          <Badge variant={CONDITION_BADGE[t.condition] ?? "neutral"} className="shrink-0">{conditionLabel(t.condition)}</Badge>
        )}
      </li>
    );
  }

  function exactToolRow(l: SessionLine) {
    const e = l.toolId ? entryByTool.get(l.toolId) : undefined;
    const s = result.lines.get(l.id);
    // Not counted on its own: retired, or it now lives in a container that goes (it's packed with that)
    if (!s) {
      const home = homeTools.find((t) => t.id === l.toolId);
      const where = home?.homeLocationId ? locations.find((x) => x.id === home.homeLocationId) : undefined;
      return (
        <li key={l.id} className="flex items-start gap-3 px-4 py-2.5 break-inside-avoid">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-(--color-text-secondary)">{l.title}</p>
            <p className="text-small text-(--color-text-secondary)">
              {l.toolRetired ? "Retired — not packed" : `Lives in ${where?.name ?? "a container that goes"} now, so it's packed with that`}
            </p>
          </div>
        </li>
      );
    }
    return (
      <li key={l.id} className="flex items-start gap-3 px-4 py-2.5 break-inside-avoid">
        <span className="pt-0.5">{l.toolId ? toolCheck(l.toolId, l.title, l.locationId, l.toolRetired) : null}</span>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium ${s.have >= s.need ? "text-(--color-text-secondary)" : "text-(--color-text-primary)"}`}>
            {l.toolId ? <Link href={`/tools/${l.toolId}`} className="hover:text-(--color-primary) hover:underline">{l.title}</Link> : l.title}
          </p>
          <p className="text-small text-(--color-text-secondary)">
            This exact tool{l.toolRetired && <span className="text-(--color-warning)"> · retired</span>}
            {l.notes && ` · ${l.notes}`}{packedByText(e)}{wentElsewhere(e, l.locationId)}
          </p>
        </div>
      </li>
    );
  }

  /** A hand count (number), or null: all of them are here */
  function setHand(l: SessionLine, n: number | null) {
    act(() => tickPackItemAction(sessionId, l.id, n === null || n > 0, l.locationId, n === null ? null : Math.max(0, Math.min(l.quantity, n))));
  }

  function groupLineRow(l: SessionLine) {
    const s = result.lines.get(l.id) ?? { have: 0, need: l.quantity };
    const scanned = lineTools.get(l.id) ?? [];
    const tick = entryByItem.get(l.id);
    // "All here" (no count) covers whatever the scans didn't
    const hand = tick ? (tick.count ?? Math.max(0, l.quantity - scanned.length)) : 0;
    // Tools that would count toward this line (not ones that live in a container that goes, or
    // have a line of their own)
    const unpacked = tools.filter((t) => t.groupId === l.toolGroupId && !packedToolIds.has(t.id) && !result.homeTools.has(t.id)
      && !lines.some((x) => x.kind === "TOOL" && x.toolId === t.id && result.lines.has(x.id)));
    const done = s.have >= s.need;
    return (
      <li key={l.id} className="px-4 py-2.5 space-y-2 break-inside-avoid">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-medium ${done ? "text-(--color-text-secondary)" : "text-(--color-text-primary)"}`}>
              {l.quantity > 1 && `${l.quantity} × `}
              {l.toolGroupId ? <Link href={`/tools/groups/${l.toolGroupId}`} className="hover:text-(--color-primary) hover:underline">{l.title}</Link> : l.title}
            </p>
            <p className="text-small text-(--color-text-secondary)">Any of this kind of tool{l.notes && ` · ${l.notes}`}</p>
          </div>
          <Progress have={s.have} need={s.need} className="shrink-0" />
        </div>
        {scanned.length > 0 && (
          <ul className="space-y-1.5 pl-3 border-l-2 border-(--color-border)">
            {scanned.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-xs font-semibold text-(--color-secondary)">{e.tool?.assetTag ?? "no tag"}</span>
                <span className="min-w-0 flex-1 text-small text-(--color-text-secondary)">
                  {e.packedBy ? `by ${e.packedBy}` : "packed"}{wentElsewhere(e, l.locationId)}
                </span>
                {!finished && (
                  <Button type="button" variant="outline" size="xs" className="no-print" disabled={isPending} onClick={() => act(() => unpackEntryAction(e.id))}>Unpack</Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {(!finished || hand > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label={`Counted by hand: ${l.title}`}>
              <span className="text-small text-(--color-text-secondary) mr-1">Counted by hand</span>
              {!finished && (
                <Button type="button" size="icon" variant="outline" className="no-print h-8 w-8" aria-label={`One fewer ${l.title}`}
                  disabled={busy || hand === 0} onClick={() => setHand(l, hand - 1)}>
                  <Minus className="h-4 w-4" aria-hidden />
                </Button>
              )}
              <span className="w-7 text-center text-sm font-medium tabular-nums text-(--color-text-primary)" aria-live="polite">{hand}</span>
              {!finished && (
                <Button type="button" size="icon" variant="outline" className="no-print h-8 w-8" aria-label={`One more ${l.title}`}
                  disabled={busy || done || hand >= l.quantity} onClick={() => setHand(l, hand + 1)}>
                  <Plus className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </div>
            {!finished && !done && (
              <Button type="button" size="xs" variant="outline" className="no-print" disabled={busy} onClick={() => setHand(l, null)}>
                All {l.quantity}
              </Button>
            )}
            {!finished && !done && unpacked.length > 0 && (
              <select aria-label={`Pack a ${l.title} without scanning`} className={`${smallSelectCls} no-print`} value="" disabled={busy}
                onChange={(e) => { const id = e.target.value; if (id) act(() => packToolAction(sessionId, id, l.locationId)); }}>
                <option value="">+ Pick a tagged one…</option>
                {unpacked.map((t) => <option key={t.id} value={t.id}>{t.assetTag ?? `${t.name} (no tag)`}</option>)}
              </select>
            )}
          </div>
        )}
      </li>
    );
  }

  function tickLineRow(l: SessionLine) {
    const tick = entryByItem.get(l.id);
    const s = result.lines.get(l.id) ?? { have: 0, need: l.quantity };
    return (
      <li key={l.id} className="px-4 py-2.5 break-inside-avoid">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={!!tick} disabled={busy}
            onChange={(e) => { const packed = e.target.checked; act(() => tickPackItemAction(sessionId, l.id, packed, l.locationId)); }} />
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-medium ${s.have >= s.need ? "text-(--color-text-secondary)" : "text-(--color-text-primary)"}`}>
              {l.quantity > 1 && `${l.quantity} × `}{l.title}
              {l.kind === "PART_BOX" && <Badge variant="info" className="ml-2 align-middle">{PACK_LINE_KIND_LABELS.PART_BOX}</Badge>}
            </span>
            {(l.notes || l.usuallyHolds || tick?.packedBy) && (
              <span className="block text-small text-(--color-text-secondary)">
                {[l.notes, l.usuallyHolds && `Usually holds ${l.usuallyHolds}`, tick?.packedBy && `ticked by ${tick.packedBy}`].filter(Boolean).join(" · ")}
              </span>
            )}
          </span>
        </label>
      </li>
    );
  }

  function lineRow(l: SessionLine) {
    if (l.kind === "TOOL") return exactToolRow(l);
    if (l.kind === "TOOL_GROUP" && l.toolGroupId) return groupLineRow(l);
    return tickLineRow(l);
  }

  /** Everything in one place: tools that live there, then lines planned for it */
  function contents(id: string) {
    const ts = toolsAt.get(id) ?? [];
    const ls = linesAt.get(id) ?? [];
    if (!ts.length && !ls.length) return null;
    return (
      <ul className="divide-y divide-(--color-border)">
        {ts.map(homeToolRow)}
        {ls.map(lineRow)}
      </ul>
    );
  }

  function allHere(id: string, name: string) {
    const p = at(id);
    if (finished || p.need === 0 || p.have >= p.need) return null;
    return (
      <Button type="button" size="xs" variant="outline" className="no-print shrink-0" disabled={busy} aria-label={`All here: ${name}`}
        onClick={() => act(() => packAllHereAction(sessionId, id), true)}>
        All here
      </Button>
    );
  }

  const intoLoc = into ? locById.get(into) : undefined;
  const intoLeft = into ? stillToPack(into) : [];
  const loose = linesAt.get(LOOSE) ?? [];
  const empty = result.needed === 0;
  const checklist = useMemo(() => buildChecklist(locations, lines, homeTools, result, entries), [locations, lines, homeTools, result, entries]);

  return (
    <>
    {/* Printing gives a checklist laid out like the toolboxes, not this screen */}
    <PackChecklist
      title={title}
      subtitle={[subtitle, `${result.packed} of ${result.needed} packed`, finished && "finished"].filter(Boolean).join(" · ")}
      checklist={checklist}
      showState
      extras={extras.map((e) => `${e.tool ? toolLabel(e.tool) : "Tool"}${e.locationId ? ` (in ${pathOf(e.locationId)})` : ""}`)}
    />
    <div className="space-y-6 print:hidden">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <PageTitle help="packing">{title}</PageTitle>
          <p className="text-body text-(--color-text-secondary) mt-1">
            <Link href={`/competitions/${competitionId}`} className="hover:text-(--color-primary) hover:underline">{subtitle || "Event page"}</Link>
            {finished && <> · <Badge variant="neutral">Finished</Badge></>}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2 sm:justify-end">
          <Button variant="outline" size="sm" onClick={() => printPage({ packingChecklist: sessionId })}>Print checklist</Button>
          {manager && (
            <Button variant="outline" size="sm" disabled={isPending}
              onClick={() => act(() => finishPackingAction(sessionId, !finished), true)}>
              {finished ? "Reopen" : "Finish packing"}
            </Button>
          )}
          {manager && (
            <Button variant="dangerOutline" size="sm" disabled={isPending}
              onClick={() => {
                if (!confirm("Delete this packing and everything ticked on it?")) return;
                act(async () => { const r = await deletePackSessionAction(sessionId); if (r.success) router.push("/packing"); return r; });
              }}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Progress */}
      <div className="card space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-h3 text-(--color-text-primary)">{result.packed} of {result.needed} packed</p>
          {result.done && <p className="text-small font-medium text-(--color-success)">Everything&apos;s packed</p>}
        </div>
        <div className="h-2 rounded-full bg-(--color-surface-overlay) overflow-hidden" role="progressbar" aria-label="Packed"
          aria-valuemin={0} aria-valuemax={result.needed} aria-valuenow={result.packed}>
          <div className={`h-full rounded-full ${result.done ? "bg-(--color-success)" : "bg-(--color-primary)"}`} style={{ width: `${pct}%` }} />
        </div>
        {containers.length > 0 && (
          <p className="text-small text-(--color-text-secondary)">
            {containers.map((c, i) => {
              const p = at(c.id);
              return (
                <span key={c.id}>
                  {i > 0 && " · "}
                  <a href={`#${anchor(c.id)}`} className="hover:text-(--color-primary) hover:underline">{c.name} {p.have}/{p.need}</a>
                </span>
              );
            })}
            {loose.length > 0 && <> · <a href={`#${anchor(LOOSE)}`} className="hover:text-(--color-primary) hover:underline">Loose {at(LOOSE).have}/{at(LOOSE).need}</a></>}
          </p>
        )}
      </div>

      {error && <div role="alert" className="rounded-md bg-(--color-danger)/10 border border-(--color-danger)/20 px-4 py-3 text-sm text-(--color-danger)">{error}</div>}

      {/* Scanning */}
      {!finished && (
        <div className="no-print card space-y-3">
          <div className="space-y-1">
            <label className="text-sm font-medium text-(--color-text-primary)" htmlFor="pack-into">Packing into</label>
            <select id="pack-into" className={selectCls} value={into}
              onChange={(e) => { setInto(e.target.value); if (e.target.value && !scanning) jumpTo(e.target.value); }}>
              <option value="">Not saying</option>
              {containers.map((c) => (
                <optgroup key={c.id} label={`${c.name} (${locationKindLabel(c.kind).toLowerCase()})`}>
                  <option value={c.id}>{c.name}</option>
                  {(kidsOf.get(c.id) ?? []).map((k) => <option key={k.id} value={k.id}>{c.name}{PATH_SEP}{k.name}</option>)}
                </optgroup>
              ))}
              {intoLoc && !containers.some((c) => c.id === containerOf(into)) && <option value={into}>{pathOf(into)}</option>}
            </select>
          </div>
          {scanning ? (
            <BarcodeScanner continuous onScan={onScan} onClose={stopScanning} closeLabel="Done scanning" />
          ) : (
            <Button className="w-full" onClick={() => setScanning(true)}>Scan</Button>
          )}
          <p className="text-small text-(--color-text-secondary)">
            Scan a toolbox, drawer or tote first and every tool after goes into it, or scan a tool, then where it&apos;s going.
            A tool packed somewhere other than its plan still counts.
          </p>
          {/* What's left where you're packing, so there's no need to scroll away from the camera */}
          {intoLoc && (
            <div className="rounded-md border border-(--color-border) px-3 py-2 space-y-1" aria-live="polite">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-(--color-text-primary)">
                {pathOf(into)} <Progress have={at(into).have} need={at(into).need} />
              </p>
              {intoLeft.length > 0 ? (
                <p className="text-small text-(--color-text-secondary)">Still to pack: {intoLeft.slice(0, 10).join(", ")}{intoLeft.length > 10 ? `, and ${intoLeft.length - 10} more` : ""}</p>
              ) : (
                <p className="text-small text-(--color-success)">{at(into).need ? "All packed here." : "Nothing is planned here."}</p>
              )}
            </div>
          )}
          {log.length > 0 && (
            <ul className="space-y-1 border-t border-(--color-border) pt-2" aria-live="polite">
              {log.map((l, i) => (
                <li key={i} className={`text-sm ${l.tone === "error" ? "text-(--color-danger)" : l.tone === "ok" ? "text-(--color-success)" : "text-(--color-text-secondary)"}`}>{l.text}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Where is it? */}
      {!empty && (
        <div className="no-print space-y-2">
          <label htmlFor="pack-find" className="sr-only">Where is it?</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-(--color-text-secondary)" aria-hidden />
            <input id="pack-find" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Where is it? Search tools, tags, part boxes…"
              className={`${selectCls} pl-9`} autoComplete="off" />
          </div>
          {query.trim().length >= 2 && (
            found.length > 0 ? (
              <ul className="card p-0 divide-y divide-(--color-border)" aria-label="Where it is">
                {found.map((f) => (
                  <li key={f.key}>
                    {jumpable(f.target) ? (
                      <a href={`#${anchor(f.target)}`} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2 hover:bg-(--color-row-hover-link)">
                        <span className="text-sm font-medium text-(--color-text-primary)">{f.text}</span>
                        <span className="text-small text-(--color-text-secondary)">→ {f.where}</span>
                      </a>
                    ) : (
                      <p className="flex flex-wrap items-baseline gap-x-2 px-4 py-2">
                        <span className="text-sm font-medium text-(--color-text-primary)">{f.text}</span>
                        <span className="text-small text-(--color-text-secondary)">→ {f.where}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-small text-(--color-text-secondary)">Nothing on the plan matches “{query.trim()}”.</p>
            )
          )}
        </div>
      )}

      {empty && (
        <div className="card text-center py-8 text-body text-(--color-text-secondary)">
          Nothing is planned to go to competitions yet. <Link href="/packing" className="text-(--color-secondary) hover:underline">Fill a toolbox or tote</Link> first.
        </div>
      )}

      {/* Each container, drawer by drawer */}
      {containers.map((c) => {
        const p = at(c.id);
        const kids = kidsOf.get(c.id) ?? [];
        const own = contents(c.id);
        return (
          <section key={c.id} id={anchor(c.id)} aria-labelledby={`${anchor(c.id)}-h`}
            className={`card p-0 overflow-hidden scroll-mt-24 print-break-inside-auto ${into && containerOf(into) === c.id ? "ring-2 ring-(--color-primary)/40" : ""}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 border-b border-(--color-border) bg-(--color-surface-overlay)/50">
              <KindIcon kind={c.kind} className="h-5 w-5 shrink-0 text-(--color-primary)" />
              <h2 id={`${anchor(c.id)}-h`} className="min-w-0 flex-1 text-h3 text-(--color-text-primary)">
                {c.name} <span className="font-mono text-xs font-normal text-(--color-text-secondary)">{c.code}</span>
              </h2>
              <Progress have={p.have} need={p.need} />
              {allHere(c.id, c.name)}
            </div>
            {own}
            {kids.map((k) => {
              const kp = at(k.id);
              const inner = contents(k.id);
              return (
                <div key={k.id} id={anchor(k.id)} className={`scroll-mt-24 border-t border-(--color-border) first:border-t-0 ${into === k.id ? "bg-(--color-primary)/5" : ""}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2.5 pb-1">
                    <h3 className="min-w-0 flex-1 text-sm font-semibold text-(--color-text-primary)">
                      {k.name} <span className="font-mono text-xs font-normal text-(--color-text-secondary)">{k.code}</span>
                    </h3>
                    {kp.need > 0 ? <Progress have={kp.have} need={kp.need} /> : <span className="text-small text-(--color-text-secondary)">Empty</span>}
                    {allHere(k.id, `${c.name}${PATH_SEP}${k.name}`)}
                  </div>
                  {inner && <div className="pl-3">{inner}</div>}
                </div>
              );
            })}
            {!own && kids.length === 0 && (
              <p className="px-4 py-3 text-small text-(--color-text-secondary)">Nothing is planned for it yet.</p>
            )}
          </section>
        );
      })}

      {/* Loose items */}
      {loose.length > 0 && (
        <section id={anchor(LOOSE)} aria-labelledby="pk-loose-h" className="card p-0 overflow-hidden scroll-mt-24 print-break-inside-auto">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-(--color-border) bg-(--color-surface-overlay)/50">
            <h2 id="pk-loose-h" className="min-w-0 flex-1 text-h3 text-(--color-text-primary)">Loose items</h2>
            <Progress have={at(LOOSE).have} need={at(LOOSE).need} />
          </div>
          {contents(LOOSE)}
        </section>
      )}

      {/* Packed but not on the plan */}
      {extras.length > 0 && (
        <section id={anchor("extras")} className="space-y-3 scroll-mt-24" aria-labelledby="pk-extras-h">
          <div>
            <h2 id="pk-extras-h" className="text-h2 text-(--color-text-primary)">Also packed</h2>
            <p className="text-small text-(--color-text-secondary)">Tools that were packed but aren&apos;t on the plan (or more than it asks for).</p>
          </div>
          <ul className="card p-0 divide-y divide-(--color-border)">
            {extras.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-sm text-(--color-text-primary)">
                  {e.tool ? toolLabel(e.tool) : "Tool"}
                  <span className="block text-small text-(--color-text-secondary)">
                    {e.locationId ? `In ${pathOf(e.locationId)}` : "Place not said"}{e.packedBy ? ` · by ${e.packedBy}` : ""}
                  </span>
                </span>
                {!finished && (
                  <Button type="button" variant="outline" size="xs" className="no-print" disabled={isPending} onClick={() => act(() => unpackEntryAction(e.id))}>Unpack</Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
    </>
  );
}
