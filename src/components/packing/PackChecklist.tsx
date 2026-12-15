// The printed packing checklist: one column per toolbox or tote (three across), a row per drawer
// so drawer 1 of every toolbox lines up, a box to tick by each thing, then the loose items with
// room to write in more. Shown only when printing; the screen shows the interactive list.
// No hooks, so server pages (the plan) and the packing screen (with what's packed) both use it.

import { LOOSE, type PackingResult } from "@/lib/packing";
import { PATH_SEP, locationKindLabel } from "@/lib/locations";

export interface ChecklistLocation { id: string; name: string; code: string; kind: string; parentId: string | null; travels: boolean; sortOrder: number }
export interface ChecklistLine { id: string; kind: string; locationId: string | null; quantity: number; title: string; notes: string | null }
export interface ChecklistHomeTool { id: string; groupId: string; homeLocationId: string | null; name: string; assetTag: string | null }

export interface ChecklistEntry { id: string; toolId: string | null; itemId: string | null; locationId: string | null; tool: { assetTag: string | null } | null }

export interface ChecklistItem {
  key: string;
  qty: number;
  name: string;
  /** Tags: the tools that live here (packed or not), or the tools scanned toward a line */
  tags: { tag: string; packed: boolean }[];
  /** "part box", notes */
  detail: string | null;
  have: number;
  need: number;
  /** Packed into another toolbox or tote than planned: where it went */
  elsewhere: string[];
}
interface ChecklistPlace { id: string; name: string; code: string; items: ChecklistItem[] }
interface ChecklistBox { id: string; name: string; code: string; kind: string; own: ChecklistItem[]; areas: ChecklistPlace[] }
export interface Checklist { boxes: ChecklistBox[]; loose: ChecklistItem[] }

/** Write-in lines at the end, for things that aren't on the list yet */
const WRITE_INS = 6;
const COLUMNS = 3;

/**
 * What goes where, from the plan and what computePacking made of it (no entries for a blank
 * checklist). Things computePacking doesn't count — a line in a place that doesn't travel, a
 * retired tool's line — are left off, the same as on screen. Each thing stays where it was
 * planned; if it was packed into another toolbox or tote, it says where.
 */
export function buildChecklist(
  locations: ChecklistLocation[],
  lines: ChecklistLine[],
  homeTools: ChecklistHomeTool[],
  result: PackingResult,
  entries: ChecklistEntry[] = [],
): Checklist {
  const byId = new Map(locations.map((l) => [l.id, l]));
  const containerOf = (id: string | null) => {
    const l = id ? byId.get(id) : undefined;
    return l ? (l.parentId ?? l.id) : null;
  };
  const pathOf = (id: string) => {
    const l = byId.get(id);
    const p = l?.parentId ? byId.get(l.parentId) : null;
    return l ? (p ? `${p.name}${PATH_SEP}${l.name}` : l.name) : "somewhere else";
  };
  /** Where an entry went, when that isn't the container (or loose) it was planned for */
  const wentElsewhere = (e: ChecklistEntry | undefined, plannedAt: string | null) =>
    e?.locationId && containerOf(e.locationId) !== containerOf(plannedAt) ? pathOf(e.locationId) : null;
  const add = (list: string[], where: string | null) => { if (where && !list.includes(where)) list.push(where); };

  const entryByTool = new Map(entries.filter((e) => e.toolId).map((e) => [e.toolId!, e]));
  const entryByItem = new Map(entries.filter((e) => e.itemId).map((e) => [e.itemId!, e]));
  const toolsOfLine = new Map<string, ChecklistEntry[]>();
  for (const e of entries) {
    const use = result.entries.get(e.id);
    if (use?.kind === "line") toolsOfLine.set(use.lineId, [...(toolsOfLine.get(use.lineId) ?? []), e]);
  }

  // Tools that live in a place, one entry per kind of tool: "2× Hex key set"
  const toolsAt = new Map<string, Map<string, ChecklistItem>>();
  for (const t of homeTools) {
    const h = result.homeTools.get(t.id);
    if (!h || !t.homeLocationId) continue;
    const at = toolsAt.get(t.homeLocationId) ?? new Map<string, ChecklistItem>();
    toolsAt.set(t.homeLocationId, at);
    const g = at.get(t.groupId) ?? { key: `g-${t.homeLocationId}-${t.groupId}`, qty: 0, name: t.name, tags: [], detail: null, have: 0, need: 0, elsewhere: [] };
    at.set(t.groupId, g);
    g.qty++; g.need++;
    if (h.packed) {
      g.have++;
      add(g.elsewhere, wentElsewhere(entryByTool.get(t.id), t.homeLocationId));
    }
    if (t.assetTag) g.tags.push({ tag: t.assetTag, packed: h.packed });
  }
  const linesAt = new Map<string, ChecklistItem[]>();
  for (const l of lines) {
    const s = result.lines.get(l.id);
    if (!s) continue;
    const k = l.locationId ?? LOOSE;
    const detail = [l.kind === "PART_BOX" ? "part box" : null, l.notes?.trim() || null].filter(Boolean).join(" · ") || null;
    const scanned = toolsOfLine.get(l.id) ?? [];
    const elsewhere: string[] = [];
    for (const e of [...scanned, entryByItem.get(l.id)]) add(elsewhere, wentElsewhere(e, l.locationId));
    // An exact tool's tag is already in its title
    const tags = l.kind === "TOOL" ? [] : scanned.flatMap((e) => (e.tool?.assetTag ? [{ tag: e.tool.assetTag, packed: true }] : []));
    linesAt.set(k, [...(linesAt.get(k) ?? []), { key: l.id, qty: l.quantity, name: l.title, tags, detail, have: s.have, need: s.need, elsewhere }]);
  }
  const itemsAt = (id: string): ChecklistItem[] => [
    ...[...(toolsAt.get(id)?.values() ?? [])]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => ({ ...g, tags: g.tags.sort((a, b) => a.tag.localeCompare(b.tag)) })),
    ...(linesAt.get(id) ?? []),
  ];

  const boxes = locations
    .filter((l) => !l.parentId && l.travels)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id, name: c.name, code: c.code, kind: c.kind,
      own: itemsAt(c.id),
      areas: locations
        .filter((l) => l.parentId === c.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((a) => ({ id: a.id, name: a.name, code: a.code, items: itemsAt(a.id) })),
    }));
  return { boxes, loose: itemsAt(LOOSE) };
}

/** A box to tick with a pen (about 3mm), with a check mark when it's already packed */
function Tick({ done }: { done: boolean }) {
  return (
    <span aria-hidden className="mt-[2pt] inline-flex h-[9pt] w-[9pt] shrink-0 items-center justify-center border border-black">
      {done && <span className="text-[7.5pt] font-bold leading-none">✓</span>}
    </span>
  );
}

function Item({ item, showState }: { item: ChecklistItem; showState: boolean }) {
  const done = showState && item.need > 0 && item.have >= item.need;
  const partly = showState && item.have > 0 && !done;
  const tags = item.tags;
  return (
    <li className="flex gap-1.5 break-inside-avoid">
      <Tick done={done} />
      <span className="min-w-0">
        {item.qty > 1 && <span className="font-semibold">{item.qty}× </span>}
        {item.name}
        {tags.length > 0 && (
          <span className="text-[8pt] text-(--color-text-secondary)">
            {" · "}
            {tags.map((t, i) => (
              <span key={`${t.tag}-${i}`}>
                {i > 0 && ", "}
                <span className="whitespace-nowrap">{t.tag}{partly && t.packed && <b className="text-(--color-text-primary)"> ✓</b>}</span>
              </span>
            ))}
          </span>
        )}
        {item.detail && <span className="text-[8pt] text-(--color-text-secondary)"> · {item.detail}</span>}
        {partly && <span className="text-[8pt] font-semibold"> ({item.have} of {item.need} packed)</span>}
        {showState && item.elsewhere.length > 0 && <span className="text-[8pt] font-semibold"> → packed in {item.elsewhere.join(", ")}</span>}
      </span>
    </li>
  );
}

function Items({ items, showState }: { items: ChecklistItem[]; showState: boolean }) {
  return (
    <ul className="space-y-0.5">
      {items.map((i) => <Item key={i.key} item={i} showState={showState} />)}
    </ul>
  );
}

// Long words (a URL in the notes) wrap inside their column instead of running into the next one
const cell = "border border-black px-2 py-1.5 align-top [overflow-wrap:anywhere]";
const placeName = "text-[8.5pt] font-semibold uppercase tracking-wide";
const code = "font-mono text-[7.5pt] font-normal text-(--color-text-secondary)";

/** The checklist, for printing only */
export function PackChecklist({ title, subtitle, checklist, showState, extras = [] }: {
  title: string;
  /** Date, place, how much is packed */
  subtitle?: string;
  checklist: Checklist;
  /** Tick what's already packed (a packing session); a blank checklist otherwise */
  showState: boolean;
  /** Packed but not on the plan */
  extras?: string[];
}) {
  const { boxes, loose } = checklist;
  const cols = Math.min(COLUMNS, boxes.length);
  const bands: ChecklistBox[][] = [];
  for (let i = 0; i < boxes.length; i += COLUMNS) bands.push(boxes.slice(i, i + COLUMNS));

  return (
    <div className="hidden print:block text-[9.5pt] leading-snug text-(--color-text-primary)">
      <h1 className="text-[15pt] font-bold">{title}</h1>
      {subtitle && <p className="text-[9.5pt] text-(--color-text-secondary)">{subtitle}</p>}

      {!boxes.length && !loose.length && <p className="mt-4">Nothing is planned to go to competitions yet.</p>}

      {bands.map((band, b) => {
        const rows = Math.max(0, ...band.map((c) => c.areas.length));
        // A row for what's in each toolbox itself (and everything in a tote without sections)
        const ownRow = band.some((c) => c.own.length > 0 || c.areas.length === 0);
        const pad = Array.from({ length: cols - band.length });
        return (
          <table key={b} className="mt-3 w-full table-fixed border-collapse">
            <thead>
              <tr>
                {band.map((c) => (
                  <th key={c.id} scope="col" className={`${cell} text-left text-[10.5pt] font-bold`}>
                    {c.name} <span className={code}>{c.code}</span>
                  </th>
                ))}
                {pad.map((_, i) => <th key={`p${i}`} aria-hidden />)}
              </tr>
            </thead>
            <tbody>
              {ownRow && (
                <tr>
                  {band.map((c) => (
                    <td key={c.id} className={cell}>
                      {c.areas.length > 0 && c.own.length > 0 && (
                        <p className={`${placeName} mb-0.5`}>In the {locationKindLabel(c.kind).toLowerCase()} itself</p>
                      )}
                      {c.own.length > 0
                        ? <Items items={c.own} showState={showState} />
                        : c.areas.length === 0 && <p className="text-(--color-text-secondary)">Nothing planned</p>}
                    </td>
                  ))}
                  {pad.map((_, i) => <td key={`p${i}`} />)}
                </tr>
              )}
              {Array.from({ length: rows }, (_, r) => (
                <tr key={r}>
                  {band.map((c) => {
                    const a = c.areas[r];
                    return (
                      <td key={c.id} className={cell}>
                        {a && (
                          <>
                            <p className={`${placeName} mb-0.5`}>{a.name} <span className={code}>{a.code}</span></p>
                            {a.items.length > 0 ? <Items items={a.items} showState={showState} /> : <p className="text-(--color-text-secondary)">—</p>}
                          </>
                        )}
                      </td>
                    );
                  })}
                  {pad.map((_, i) => <td key={`p${i}`} />)}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}

      <section className="mt-4 break-inside-avoid">
        <h2 className="border-b border-black pb-0.5 text-[10.5pt] font-bold">Loose items <span className="font-normal text-(--color-text-secondary)">· not in a toolbox or tote</span></h2>
        <ul className="mt-1.5 columns-3 gap-6 space-y-0.5 [overflow-wrap:anywhere]">
          {loose.map((i) => <Item key={i.key} item={i} showState={showState} />)}
          {Array.from({ length: WRITE_INS }, (_, i) => (
            <li key={`w${i}`} className="flex gap-1.5 break-inside-avoid" aria-hidden>
              <Tick done={false} />
              <span className="mt-[0.9em] flex-1 border-b border-(--color-border-strong)" />
            </li>
          ))}
        </ul>
      </section>

      {extras.length > 0 && (
        <section className="mt-4 break-inside-avoid">
          <h2 className="border-b border-black pb-0.5 text-[10.5pt] font-bold">Also packed <span className="font-normal text-(--color-text-secondary)">· not on the plan</span></h2>
          <ul className="mt-1.5 columns-3 gap-6 space-y-0.5 [overflow-wrap:anywhere]">
            {extras.map((e, i) => <li key={i} className="flex gap-1.5 break-inside-avoid"><Tick done />{e}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
