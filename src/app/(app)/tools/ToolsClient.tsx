"use client";

import { Fragment, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { GripVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Th, Td } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { useViewOnly } from "@/components/access/ViewOnly";
import { CardLink, ExpandToggle, FolderBar, FolderTree, Thumb, buildFolders, filterControlCls, folderKey, useFolderTree } from "@/components/folders/FolderTree";
import { cn } from "@/lib/utils";
import { CLOSED_TOOL_FOLDERS_COOKIE, TOOL_TYPE_OPTIONS, toolTypeLabel, unitCount } from "@/lib/tools/folders";
import { moveToolGroupAction } from "@/app/actions/tool-groups";
import { ToolDialog, type ToolTab } from "./ToolDialog";
import { CheckinButton } from "./CheckinButton";
import { CONDITION_BADGE, isAvailable, type GroupOption, type SubcategoryOption, type ToolRow } from "./tool-helpers";
import { conditionLabel } from "./[id]/unit-labels";
import { HomeLink } from "./[id]/HomeLink";
import { PATH_SEP } from "@/lib/locations";

interface Props {
  /** The tools on this tab (units in use) */
  tools:         ToolRow[];
  /** All tools: folders → sub-categories → tool groups. Otherwise a plain list of tools (the other tabs). */
  folders:       boolean;
  /** The team's sub-categories (sub-folders) */
  subcategories: SubcategoryOption[];
  /** Each group's own photo, by group id */
  groupImages:   Record<string, string | null>;
  /** The team's tool groups (moving a tool to another group) */
  groups:        GroupOption[];
  canEdit:       boolean;
  currentUserId: string;
  myCertNames:   string[];
  /** Server time (ms) — keeps rendering pure when marking overdue checkouts */
  now:           number;
  /** Folders this person closed (from their cookie) */
  initialClosed: string[];
}

/** Conditions the Needs maintenance tab lists */
const NEEDS_ATTENTION: readonly string[] = ["NEEDS_REPAIR", "OUT_OF_SERVICE", "OUT_FOR_MAINTENANCE"];
/** The location filter's choice for tools with no home location */
const NO_LOCATION = "\u0000none";

const conditionText = (c: string) => conditionLabel(c);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** "Cordless drill · TOOL-0003" */
const unitLabel = (t: ToolRow) => (t.assetTag ? `${t.name} · ${t.assetTag}` : t.name);
const byTag = (a: ToolRow, b: ToolRow) => (a.assetTag ?? "").localeCompare(b.assetTag ?? "", undefined, { numeric: true });

/** The location filter: a place matches the tools in it and in its drawers or sections */
const inPlace = (home: string | null, place: string) => {
  const h = home?.trim().toLowerCase();
  const p = place.toLowerCase();
  return !!h && (h === p || h.startsWith(p + PATH_SEP.toLowerCase()));
};

/** Search: group name, asset tag, serial number, location, sub-category */
const matches = (t: ToolRow, q: string) =>
  [t.name, t.assetTag, t.serialNumber, t.homeLocation, t.subcategoryName].some((v) => (v ?? "").toLowerCase().includes(q));

/** What every tool row needs to show its checkout and buttons */
interface UnitCtx {
  currentUserId: string;
  canEdit:       boolean;
  viewOnly:      boolean;
  now:           number;
  onOpen:        (id: string, tab: ToolTab) => void;
}

/** Who has it and when it's due back ("You · due Dec 3 (overdue)") */
function CheckoutNote({ tool, ctx }: { tool: ToolRow; ctx: UnitCtx }) {
  const c = tool.checkout;
  if (!c) return null;
  const overdue = new Date(c.expectedReturn).getTime() < ctx.now;
  return (
    <span className={cn("text-small", overdue ? "font-medium text-(--color-danger)" : "text-(--color-text-secondary)")}>
      {c.userId === ctx.currentUserId ? "You" : c.userName} · due {shortDate(c.expectedReturn)}{overdue ? " (overdue)" : ""}
    </span>
  );
}

/** Check out (when it's free) or Check in (your own checkout, or anyone's for tool managers) */
function UnitAction({ tool, ctx }: { tool: ToolRow; ctx: UnitCtx }) {
  const c = tool.checkout;
  if (c) return c.userId === ctx.currentUserId || ctx.canEdit ? <CheckinButton checkoutId={c.id} toolName={unitLabel(tool)} /> : null;
  if (isAvailable(tool) && !ctx.viewOnly) {
    return <Button size="sm" variant="outline" onClick={() => ctx.onOpen(tool.id, "checkout")} aria-label={`Check out ${unitLabel(tool)}`}>Check out</Button>;
  }
  return null;
}

/** A tool's asset tag — opens the tool's window */
function TagButton({ tool, ctx, className }: { tool: ToolRow; ctx: UnitCtx; className?: string }) {
  return (
    <button type="button" onClick={() => ctx.onOpen(tool.id, "details")} aria-label={`Open ${unitLabel(tool)}`}
      className={cn("whitespace-nowrap font-mono text-xs font-semibold text-(--color-secondary) hover:text-(--color-primary) hover:underline", className)}>
      {tool.assetTag ?? "no tag"}
    </button>
  );
}

/**
 * The tools list. All tools: folders (tool types) → sub-categories → tool groups, each group opening to
 * its tools. The other tabs (Mine, Checked out, …) are about single tools, so they're a plain list.
 * A tool opens in a window over the list.
 */
export function ToolsClient({ tools, folders, subcategories, groupImages, groups, canEdit, currentUserId, myCertNames, now, initialClosed }: Props) {
  const [open, setOpen] = useState<{ id: string; tab: ToolTab } | null>(null);
  const viewOnly = useViewOnly();
  const ctx: UnitCtx = { currentUserId, canEdit, viewOnly, now, onOpen: (id, tab) => setOpen({ id, tab }) };
  const selected = open ? tools.find((t) => t.id === open.id) ?? null : null;

  return (
    <>
      {folders
        ? <ToolFolders tools={tools} subcategories={subcategories} groupImages={groupImages} canSort={canEdit && !viewOnly} initialClosed={initialClosed} ctx={ctx} />
        : <ToolList tools={tools} ctx={ctx} />}

      {selected && open && (
        <ToolDialog
          key={selected.id}
          tool={selected}
          initialTab={open.tab}
          canEdit={canEdit}
          currentUserId={currentUserId}
          hasCert={!selected.requiresCertification || !selected.certificationName || myCertNames.includes(selected.certificationName)}
          onClose={() => setOpen(null)}
          groups={groups}
        />
      )}
    </>
  );
}

// ── The other tabs: one row per tool ──────────────────────────────────────────

function ToolList({ tools, ctx }: { tools: ToolRow[]; ctx: UnitCtx }) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const displayed = q ? tools.filter((t) => matches(t, q)) : tools;

  return (
    <>
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search tools, tags, locations…"
        aria-label="Search tools"
        className={cn(filterControlCls, "w-full sm:max-w-sm")}
      />
      {displayed.length === 0 ? (
        <div className="card text-center py-10">
          <p className="text-body text-(--color-text-secondary)">No tools match “{search.trim()}”.</p>
        </div>
      ) : (
        <ul className="card divide-y divide-(--color-border) overflow-hidden p-0">
          {displayed.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <Thumb src={t.image} name={t.name} />
              <button type="button" onClick={() => ctx.onOpen(t.id, "details")} className="group min-w-0 flex-1 text-left">
                <span className="block break-words font-medium text-(--color-secondary) group-hover:text-(--color-primary) group-hover:underline">
                  {t.name}
                  {t.assetTag && <span className="font-mono text-xs font-semibold text-(--color-text-secondary)"> · {t.assetTag}</span>}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant={CONDITION_BADGE[t.condition] ?? "neutral"}>{conditionText(t.condition)}</Badge>
                  {t.homeLocation && <span className="text-small text-(--color-text-secondary)">{t.homeLocation}</span>}
                  <CheckoutNote tool={t} ctx={ctx} />
                </span>
              </button>
              <div className="flex shrink-0 gap-1.5"><UnitAction tool={t} ctx={ctx} /></div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ── All tools: folders → sub-categories → tool groups → tools ─────────────────

interface Group {
  id:                    string;
  name:                  string;
  toolType:              string;
  subcategoryId:         string | null;
  /** The group's photo, else the first of its tools' own */
  image:                 string | null;
  requiresCertification: boolean;
  certificationName:     string | null;
  /** Every tool of the group (on this list) — the counts */
  all:                   ToolRow[];
  /** The ones that match the search and filters — the rows */
  units:                 ToolRow[];
}

function ToolFolders({ tools, subcategories, groupImages, canSort, initialClosed, ctx }: {
  tools: ToolRow[]; subcategories: SubcategoryOption[]; groupImages: Record<string, string | null>;
  canSort: boolean; initialClosed: string[]; ctx: UnitCtx;
}) {
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("");
  const [, startMove] = useTransition();

  // A moved group shows in its new folder straight away
  const [shown, moveShown] = useOptimistic(tools, (state, m: { groupId: string; toolType: string; subId: string | null; subName: string | null }) =>
    state.map((t) => (t.groupId === m.groupId ? { ...t, toolType: m.toolType, subcategoryId: m.subId, subcategoryName: m.subName } : t)));

  /** File a group in a folder or sub-folder (mouse and touch dragging both end here) */
  function move(groupId: string, toolType: string, subId: string | null) {
    const t = shown.find((x) => x.groupId === groupId);
    if (!t || (t.toolType === toolType && (t.subcategoryId ?? null) === subId)) return;
    const subName = subId ? subcategories.find((s) => s.id === subId)?.name ?? null : null;
    const where = subName ? `${toolTypeLabel(toolType)} › ${subName}` : toolTypeLabel(toolType);
    startMove(async () => {
      moveShown({ groupId, toolType, subId, subName });
      const res = await moveToolGroupAction(groupId, toolType, subId);
      if (res.success) toast.success(`Moved ${t.name} to ${where}`);
      else toast.error(res.error ?? "Couldn't move it.");
    });
  }

  // Filters
  const q = search.trim().toLowerCase();
  const filtering = !!(q || location || status);

  const tree = useFolderTree({
    cookie: CLOSED_TOOL_FOLDERS_COOKIE, cookiePath: "/tools", initialClosed, canSort, filtering,
    target: "tool-folder", onMove: move,
  });
  const { dragging, mouseDrag, dragSource, touchSource } = tree;

  // Every place tools live, plus each toolbox (or tote) on its own: "Red toolbox" lists its drawers' tools too
  const homes = tools.map((t) => t.homeLocation?.trim()).filter((v): v is string => !!v);
  const locations = [...new Set([...homes, ...homes.filter((h) => h.includes(PATH_SEP)).map((h) => h.split(PATH_SEP)[0])])]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const hasUnplaced = tools.some((t) => !t.homeLocation?.trim());
  const passes = (t: ToolRow) =>
    (!q || matches(t, q)) &&
    (!location || (location === NO_LOCATION ? !t.homeLocation?.trim() : inPlace(t.homeLocation, location))) &&
    (!status || (status === "available" ? isAvailable(t) : status === "out" ? !!t.checkout : NEEDS_ATTENTION.includes(t.condition)));

  // Tool groups, each with its tools by asset tag. A group shows when any of its tools match.
  const byGroup = new Map<string, ToolRow[]>();
  for (const t of shown) byGroup.set(t.groupId, [...(byGroup.get(t.groupId) ?? []), t]);
  const all: Group[] = [...byGroup.values()].map((list) => {
    const sorted = [...list].sort(byTag);
    const first = sorted[0];
    return {
      id: first.groupId, name: first.name, toolType: first.toolType, subcategoryId: first.subcategoryId,
      image: groupImages[first.groupId] ?? sorted.find((t) => t.image)?.image ?? null,
      requiresCertification: first.requiresCertification, certificationName: first.certificationName,
      all: sorted, units: sorted.filter(passes),
    };
  });
  const displayed = all.filter((g) => g.units.length > 0);

  const visible = buildFolders<Group>({
    folders:    TOOL_TYPE_OPTIONS,
    subfolders: subcategories.map((s) => ({ id: s.id, name: s.name, folder: s.toolType })),
    groups:     displayed,
    folderOf:   (g) => g.toolType,
    subOf:      (g) => g.subcategoryId,
    compare:    (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
    dragging:   !!dragging,
  });

  const groupHref = (g: Group) => `/tools/groups/${g.id}`;
  const free = (g: Group) => g.all.filter(isAvailable).length;
  /** "3 tools · 2 available" */
  const summary = (g: Group) => `${unitCount(g.all.length)} · ${free(g)} available`;
  const locationsOf = (g: Group) => [...new Set(g.all.map((t) => t.homeLocation?.trim()).filter(Boolean))].join(", ");
  const certBadge = (g: Group) => g.requiresCertification && (
    <Badge variant="warning" className="shrink-0">{g.certificationName ?? "Certification required"}</Badge>
  );
  /** "1 needs attention" — tools out of action (needs repair, out of service, out for maintenance) */
  const attentionBadge = (g: Group) => {
    const n = g.all.filter((t) => NEEDS_ATTENTION.includes(t.condition)).length;
    return n > 0 ? <Badge variant="warning">{n} need{n === 1 ? "s" : ""} attention</Badge> : null;
  };
  const isGroupOpen = (g: Group) => tree.isGroupOpen(g.id);
  const groupToggle = (g: Group) => {
    const open = isGroupOpen(g);
    return (
      <ExpandToggle open={open} disabled={filtering} onToggle={() => tree.toggleGroup(g.id)}
        label={open ? `Hide the tools of ${g.name}` : `Show the ${g.all.length} tools of ${g.name}`} />
    );
  };

  // ── Computers ──
  const COLUMNS = 5;
  const unitRow = (t: ToolRow) => (
    <tr key={t.id} className="frc-tr transition-colors">
      <Td className="whitespace-normal">
        <div className="flex min-w-0 flex-col pl-14">
          <TagButton tool={t} ctx={ctx} className="self-start" />
          {(t.manufacturer || t.model || t.serialNumber) && (
            <span className="text-small text-(--color-text-secondary)">
              {[[t.manufacturer, t.model].filter(Boolean).join(" "), t.serialNumber && `SN ${t.serialNumber}`].filter(Boolean).join(" · ")}
            </span>
          )}
        </div>
      </Td>
      <Td><Badge variant={CONDITION_BADGE[t.condition] ?? "neutral"}>{conditionText(t.condition)}</Badge></Td>
      <Td className="whitespace-normal"><HomeLink tool={t} className="hover:text-(--color-primary) hover:underline" /></Td>
      <Td className="whitespace-normal">{t.checkout ? <CheckoutNote tool={t} ctx={ctx} /> : <span className="text-(--color-text-secondary)">—</span>}</Td>
      <Td><div className="flex justify-end gap-1.5"><UnitAction tool={t} ctx={ctx} /></div></Td>
    </tr>
  );

  const groupRows = (g: Group, indent: boolean) => {
    const single = g.all.length === 1 ? g.all[0] : null;
    const out = g.all.filter((t) => t.checkout);
    const overdue = out.filter((t) => new Date(t.checkout!.expectedReturn).getTime() < ctx.now).length;
    return (
      <Fragment key={g.id}>
        <tr {...dragSource(g.id)} className={cn("frc-tr group transition-colors", dragging === g.id && "opacity-40", mouseDrag && "cursor-grab")}>
          <Td className="whitespace-normal">
            <div className={cn("flex items-center gap-3", indent && "pl-6")}>
              {mouseDrag && <GripVertical aria-hidden className="-ml-2 h-4 w-4 shrink-0 text-(--color-text-disabled) opacity-0 group-hover:opacity-100" />}
              <Thumb src={single?.image ?? g.image} name={g.name} />
              <div className="min-w-0">
                <Link href={groupHref(g)} draggable={false}
                  className="block font-medium text-(--color-secondary) transition-colors hover:text-(--color-primary) hover:underline">
                  {g.name}
                </Link>
                {single
                  ? <TagButton tool={single} ctx={ctx} />
                  : <span className="block text-small text-(--color-text-secondary)">{summary(g)}</span>}
              </div>
              {certBadge(g)}
              {!single && <span className="ml-auto">{groupToggle(g)}</span>}
            </div>
          </Td>
          <Td>{single ? <Badge variant={CONDITION_BADGE[single.condition] ?? "neutral"}>{conditionText(single.condition)}</Badge> : attentionBadge(g)}</Td>
          <Td className="whitespace-normal">{locationsOf(g) || "—"}</Td>
          <Td className="whitespace-normal">
            {out.length === 0 ? <span className="text-(--color-text-secondary)">—</span>
              : out.length === 1 ? <CheckoutNote tool={out[0]} ctx={ctx} />
              : <span className={cn("text-small", overdue ? "font-medium text-(--color-danger)" : "text-(--color-text-secondary)")}>
                  {out.length} checked out{overdue ? ` (${overdue} overdue)` : ""}
                </span>}
          </Td>
          <Td>{single && <div className="flex justify-end gap-1.5"><UnitAction tool={single} ctx={ctx} /></div>}</Td>
        </tr>
        {!single && isGroupOpen(g) && g.units.map(unitRow)}
      </Fragment>
    );
  };

  // ── Phones ──
  const unitEntry = (t: ToolRow) => (
    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <TagButton tool={t} ctx={ctx} />
        <Badge variant={CONDITION_BADGE[t.condition] ?? "neutral"}>{conditionText(t.condition)}</Badge>
        {t.homeLocation && <span className="break-words text-small text-(--color-text-secondary)">{t.homeLocation}</span>}
        <CheckoutNote tool={t} ctx={ctx} />
      </div>
      <div className="flex shrink-0 gap-1.5"><UnitAction tool={t} ctx={ctx} /></div>
    </li>
  );
  const groupCard = (g: Group) => {
    const many = g.all.length > 1;
    const locs = locationsOf(g);
    return (
      <li key={g.id} {...touchSource(g.id)}
        className={cn("card p-0 overflow-hidden", canSort && "select-none [-webkit-touch-callout:none] [&_*]:[-webkit-user-drag:none]", dragging === g.id && "opacity-40")}>
        <div className="flex items-center gap-3 px-4 py-3">
          <Thumb src={many ? g.image : g.all[0].image} name={g.name} />
          <CardLink href={groupHref(g)} className="min-w-0 flex-1">
            <span className="block break-words font-medium text-(--color-secondary)">{g.name}</span>
            <span className="block break-words text-small text-(--color-text-secondary)">{summary(g)}{many && locs ? ` · ${locs}` : ""}</span>
            {g.requiresCertification && <span className="mt-1 block">{certBadge(g)}</span>}
          </CardLink>
          {many && groupToggle(g)}
        </div>
        {(!many || isGroupOpen(g)) && (
          <ul className="divide-y divide-(--color-border) border-t border-(--color-border) bg-(--color-surface-overlay)">
            {(many ? g.units : g.all).map(unitEntry)}
          </ul>
        )}
      </li>
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tools, tags, serials, locations…"
          aria-label="Search tools"
          className={cn(filterControlCls, "w-full sm:max-w-xs")}
        />
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <select aria-label="Location" value={location} onChange={(e) => setLocation(e.target.value)} className={cn(filterControlCls, "min-w-0 sm:max-w-56")}>
            <option value="">All locations</option>
            {locations.map((l) => <option key={l} value={l}>{l}</option>)}
            {hasUnplaced && <option value={NO_LOCATION}>No location</option>}
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(filterControlCls, "min-w-0")}>
            <option value="">Any status</option>
            <option value="available">Available</option>
            <option value="out">Checked out</option>
            <option value="attention">Needs attention</option>
          </select>
        </div>
        {filtering && (
          <button type="button" onClick={() => { setSearch(""); setLocation(""); setStatus(""); }}
            className="text-sm text-(--color-secondary) hover:underline">Clear filters</button>
        )}
      </div>
      {displayed.length > 0 && (
        <FolderBar tree={tree} folders={visible}
          allKeys={() => [...TOOL_TYPE_OPTIONS.map((t) => t.value), ...subcategories.map((s) => folderKey(s.toolType, s.id))]}
          hint={canSort && <>
            <span className="sm:hidden">To sort a tool group, touch and hold it, then drag it onto a folder.</span>
            <span className="hidden sm:inline">To sort a tool group, drag it onto a folder. All its tools move with it.</span>
          </>} />
      )}

      {displayed.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-body text-(--color-text-secondary)">
            {filtering ? "No tools match these filters." : "No tools yet."}
          </p>
        </div>
      ) : (
        <FolderTree<Group> tree={tree} folders={visible} card={groupCard} rows={groupRows} columns={COLUMNS}
          head={
            <tr>
              <Th>Tool</Th><Th>Condition</Th><Th>Location</Th><Th>Checked out</Th>
              <Th right><span className="sr-only">Actions</span></Th>
            </tr>
          } />
      )}
    </>
  );
}
