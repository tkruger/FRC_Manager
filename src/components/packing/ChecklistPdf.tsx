// The packing checklist as a PDF, laid out like the printed one (PackChecklist): a column per
// toolbox or tote, three across, a row per drawer, a box to tick by each thing, then the loose
// items with room to write in more. The home-screen app on an iPhone can't print a page, so it
// opens this instead; the share button there prints it or saves it. Server-only.
//
// The built-in PDF fonts only have Latin characters (Windows-1252), so no ✓ or → in text: the
// tick is drawn, a packed tag says "(packed)", and names are made to fit (toLatin).

import { Document, Font, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { locationKindLabel } from "@/lib/locations";
import type { Checklist, ChecklistItem } from "./PackChecklist";

/** Characters the built-in fonts have beyond Latin-1 (Windows-1252's 0x80–0x9F) */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const fits = (ch: string) => {
  const c = ch.codePointAt(0)!;
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRA.has(ch);
};
const LOOKALIKES: Record<string, string> = {
  "→": "->", "←": "<-", "↔": "<->", "≥": ">=", "≤": "<=", "≠": "!=", "≈": "~", "−": "-", "‐": "-", "‑": "-",
  "′": "'", "″": "\"", "✓": "v", "✔": "v", "✗": "x", "✘": "x",
};
/**
 * Text the built-in fonts can draw. Anything else would come out as a different character (an
 * "İ" prints as "0"): accents are dropped (Ş → S), a few symbols spelled out (→ ->), emoji and
 * other symbols left out, and other letters (Cyrillic, Chinese…) shown as "?".
 */
export function toLatin(s: string): string {
  let out = "";
  for (const ch of s) {
    if (fits(ch)) { out += ch; continue; }
    if (/\s/.test(ch)) { out += " "; continue; }
    if (LOOKALIKES[ch] !== undefined) { out += LOOKALIKES[ch]; continue; }
    const base = ch.normalize("NFKD").replace(/\p{M}/gu, "");
    if (base && [...base].every(fits)) { out += base; continue; }
    if (/\p{L}|\p{N}/u.test(ch)) out += "?";
  }
  return out.replace(/ {2,}/g, " ");
}
/** Every string in the checklist made to fit (ids are plain ASCII, so they're unchanged) */
const latinize = <T,>(v: T): T => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === "string" ? toLatin(x) : x));

const COLUMNS = 3;
const WRITE_INS = 6;
const GRAY = "#555555";

// Words aren't hyphenated; a very long one (a URL in the notes) breaks into pieces so it wraps
// inside its column
Font.registerHyphenationCallback((word) => (word.length > 18 ? word.match(/.{1,12}/g) ?? [word] : [word]));

const s = StyleSheet.create({
  page:      { paddingVertical: 36, paddingHorizontal: 32, fontFamily: "Helvetica", fontSize: 9.5, lineHeight: 1.3, color: "#000" },
  title:     { fontSize: 15, fontFamily: "Helvetica-Bold" },
  subtitle:  { color: GRAY, marginTop: 2 },
  table:     { marginTop: 9, borderTopWidth: 1, borderLeftWidth: 1, borderColor: "#000" },
  row:       { flexDirection: "row" },
  cell:      { flex: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: "#000", paddingHorizontal: 6, paddingVertical: 4 },
  head:      { fontSize: 10.5, fontFamily: "Helvetica-Bold" },
  code:      { fontFamily: "Courier", fontSize: 7.5, color: GRAY },
  place:     { fontSize: 8.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 2 },
  muted:     { color: GRAY },
  small:     { fontSize: 8, color: GRAY },
  smallBold: { fontSize: 8, fontFamily: "Helvetica-Bold" },
  bold:      { fontFamily: "Helvetica-Bold" },
  item:      { flexDirection: "row", marginBottom: 1.5 },
  tick:      { width: 9, height: 9, borderWidth: 1, borderColor: "#000", marginTop: 1.5, marginRight: 4, alignItems: "center", justifyContent: "center" },
  itemText:  { flex: 1 },
  section:   { marginTop: 12 },
  h2:        { fontSize: 10.5, fontFamily: "Helvetica-Bold", borderBottomWidth: 1, borderColor: "#000", paddingBottom: 1.5 },
  cols:      { flexDirection: "row", marginTop: 5 },
  col:       { flex: 1, paddingRight: 14 },
  writeIn:   { flex: 1, borderBottomWidth: 0.75, borderColor: "#999", height: 11 },
});

/** A box to tick with a pen (about 3mm), with a drawn check mark when it's already packed */
function Tick({ done }: { done: boolean }) {
  return (
    <View style={s.tick}>
      {done && (
        <Svg width={7} height={7} viewBox="0 0 10 10">
          <Path d="M1.5 5.2 L4 7.8 L8.8 2" stroke="#000" strokeWidth={1.8} fill="none" />
        </Svg>
      )}
    </View>
  );
}

function Item({ item, showState }: { item: ChecklistItem; showState: boolean }) {
  const done = showState && item.need > 0 && item.have >= item.need;
  const partly = showState && item.have > 0 && !done;
  return (
    <View style={s.item} wrap={false}>
      <Tick done={done} />
      <Text style={s.itemText}>
        {item.qty > 1 && <Text style={s.bold}>{item.qty}× </Text>}
        {item.name}
        {item.tags.length > 0 && (
          <Text style={s.small}>
            {" · "}
            {/* The comma stays in the same piece of text as what comes before it: a break
                between two pieces gets a hyphen ("TOOL-9001-") */}
            {item.tags.map((t, i) => {
              const comma = i < item.tags.length - 1 ? "," : "";
              const packed = partly && t.packed;
              return (
                <Text key={`${t.tag}-${i}`}>
                  {`${i > 0 ? " " : ""}${t.tag}${packed ? "" : comma}`}
                  {packed && <Text style={s.smallBold}>{` (packed)${comma}`}</Text>}
                </Text>
              );
            })}
          </Text>
        )}
        {item.detail && <Text style={s.small}> · {item.detail}</Text>}
        {partly && <Text style={s.smallBold}> ({item.have} of {item.need} packed)</Text>}
        {showState && item.elsewhere.length > 0 && <Text style={s.smallBold}> · packed in {item.elsewhere.join(", ")}</Text>}
      </Text>
    </View>
  );
}

function Items({ items, showState }: { items: ChecklistItem[]; showState: boolean }) {
  return <>{items.map((i) => <Item key={i.key} item={i} showState={showState} />)}</>;
}

/** Split a list into columns, top to bottom then across */
function columns<T>(list: T[], n: number): T[][] {
  const per = Math.ceil(list.length / n);
  return Array.from({ length: n }, (_, i) => list.slice(i * per, (i + 1) * per));
}

export function ChecklistPdf(props: {
  title: string;
  subtitle: string;
  checklist: Checklist;
  showState: boolean;
  extras: string[];
}) {
  const { title, subtitle, checklist, showState, extras } = latinize(props);
  const { boxes, loose } = checklist;
  // As many columns as there are containers, up to three; a short last band keeps their width
  const cols = Math.min(COLUMNS, boxes.length);
  const bands: (typeof boxes)[] = [];
  for (let i = 0; i < boxes.length; i += COLUMNS) bands.push(boxes.slice(i, i + COLUMNS));
  // Loose items and the blank lines after them, in three columns
  const looseCells: ({ item: ChecklistItem } | { blank: number })[] = [
    ...loose.map((item) => ({ item })),
    ...Array.from({ length: WRITE_INS }, (_, blank) => ({ blank })),
  ];

  return (
    <Document title={title} author="FRC Manager">
      <Page size="LETTER" style={s.page}>
        <Text style={s.title}>{title}</Text>
        {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}

        {!boxes.length && !loose.length && <Text style={{ marginTop: 12 }}>Nothing is planned to go to competitions yet.</Text>}

        {bands.map((band, b) => {
          const rows = Math.max(0, ...band.map((c) => c.areas.length));
          // A row for what's in each toolbox itself (and everything in a tote without sections)
          const ownRow = band.some((c) => c.own.length > 0 || c.areas.length === 0);
          const width = `${(band.length / cols) * 100}%`;
          return (
            <View key={b} style={[s.table, { width }]}>
              <View style={s.row} wrap={false}>
                {band.map((c) => (
                  <View key={c.id} style={s.cell}>
                    <Text style={s.head}>{c.name} <Text style={s.code}>{c.code}</Text></Text>
                  </View>
                ))}
              </View>
              {ownRow && (
                <View style={s.row}>
                  {band.map((c) => (
                    <View key={c.id} style={s.cell}>
                      {c.areas.length > 0 && c.own.length > 0 && (
                        <Text style={s.place}>In the {locationKindLabel(c.kind).toLowerCase()} itself</Text>
                      )}
                      {c.own.length > 0
                        ? <Items items={c.own} showState={showState} />
                        : c.areas.length === 0 && <Text style={s.muted}>Nothing planned</Text>}
                    </View>
                  ))}
                </View>
              )}
              {Array.from({ length: rows }, (_, r) => (
                <View key={r} style={s.row}>
                  {band.map((c) => {
                    const a = c.areas[r];
                    return (
                      <View key={c.id} style={s.cell}>
                        {a && (
                          <>
                            <Text style={s.place}>{a.name} <Text style={s.code}>{a.code}</Text></Text>
                            {a.items.length > 0 ? <Items items={a.items} showState={showState} /> : <Text style={s.muted}>—</Text>}
                          </>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          );
        })}

        {/* Kept on one page unless it's longer than one */}
        <View style={s.section} wrap={looseCells.length > 36} minPresenceAhead={60}>
          <Text style={s.h2}>Loose items <Text style={[s.muted, { fontFamily: "Helvetica" }]}>· not in a toolbox or tote</Text></Text>
          <View style={s.cols}>
            {columns(looseCells, COLUMNS).map((col, c) => (
              <View key={c} style={s.col}>
                {col.map((cell) => "item" in cell
                  ? <Item key={cell.item.key} item={cell.item} showState={showState} />
                  : (
                    <View key={`w${cell.blank}`} style={s.item} wrap={false}>
                      <Tick done={false} />
                      <View style={s.writeIn} />
                    </View>
                  ))}
              </View>
            ))}
          </View>
        </View>

        {extras.length > 0 && (
          <View style={s.section} wrap={extras.length > 36} minPresenceAhead={60}>
            <Text style={s.h2}>Also packed <Text style={[s.muted, { fontFamily: "Helvetica" }]}>· not on the plan</Text></Text>
            <View style={s.cols}>
              {columns(extras, COLUMNS).map((col, c) => (
                <View key={c} style={s.col}>
                  {col.map((e, i) => (
                    <View key={i} style={s.item} wrap={false}>
                      <Tick done />
                      <Text style={s.itemText}>{e}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>
        )}
      </Page>
    </Document>
  );
}
