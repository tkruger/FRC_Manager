"use client";

import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** One series everywhere, so one color */
const COLOR = "var(--color-secondary)";

export const num = (n: number) => n.toLocaleString("en-US");
export const one = (n: number) => (n > 0 && n < 0.05 ? "<0.1" : n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 1 }));
export const pct = (n: number, of: number) => (of > 0 ? Math.min(100, Math.round((n / of) * 100)) : 0);
export const day = (key: string, year = false) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });

export function ago(last: string | null, today: string): string {
  if (!last) return "Never";
  const d = Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000);
  return d <= 0 ? "Today" : d === 1 ? "Yesterday" : d < 60 ? `${d} days ago` : day(last, true);
}

function BarTip({ active, payload }: { active?: boolean; payload?: { payload: { title: string; n: number } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-(--color-border) px-3 py-2 text-xs" style={{ backgroundColor: "var(--color-surface)", boxShadow: "var(--shadow-md)" }}>
      <p className="text-(--color-text-secondary)">{p.title}</p>
      <p className="font-semibold text-(--color-text-primary)">{num(p.n)} action{p.n === 1 ? "" : "s"}</p>
    </div>
  );
}

/** Actions a day (a week, for the longer periods) */
export function ActivityChart({ days, dayKeys }: { days: number[]; dayKeys: string[] }) {
  const step = dayKeys.length > 30 ? 7 : 1;
  const points: { label: string; title: string; n: number }[] = [];
  // Whole weeks counted back from today: the first bar may be a short one, the last never is
  for (let end = dayKeys.length; end > 0; end -= step) {
    const start = Math.max(0, end - step);
    points.unshift({
      label: day(dayKeys[start]),
      title: end - start > 1 ? `${day(dayKeys[start])} – ${day(dayKeys[end - 1], true)}` : day(dayKeys[start], true),
      n: days.slice(start, end).reduce((s, x) => s + x, 0),
    });
  }
  const unit = step === 7 ? "week" : "day";
  const tick = { fontSize: 11, fill: "var(--color-text-secondary)" };
  return (
    <section className="card space-y-3">
      <h2 className="text-h3 text-(--color-text-primary)">Actions per {unit}</h2>
      <div role="img" aria-label={`Actions per ${unit}. ${points.map((p) => `${p.title}: ${p.n}`).join("; ")}`}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={points} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: "var(--color-border)" }} minTickGap={24} />
            <YAxis allowDecimals={false} width={44} tick={tick} tickLine={false} axisLine={false} tickFormatter={num} />
            <Tooltip content={<BarTip />} cursor={{ fill: "var(--color-border)", fillOpacity: 0.4 }} />
            <Bar dataKey="n" fill={COLOR} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export interface BarRow { key: string; label: string; value: number; shown: string; detail: string; href?: string }

/** The longest bar's share of the row, leaving room for the value at its tip */
const FULL = 82;

/** Ranked horizontal bars. `mark`: a line across all of them (the middle team) */
export function RankedBars({ rows, mark = 0, max: fixed }: { rows: BarRow[]; mark?: number; max?: number }) {
  const max = fixed ?? Math.max(1e-9, mark, ...rows.map((r) => r.value));
  return (
    <ul>
      {rows.map((r) => {
        const body = (
          <>
            <span className="w-24 shrink-0 truncate text-sm text-(--color-text-primary) sm:w-32">{r.label}</span>
            <span className="relative flex h-7 min-w-0 flex-1 items-center">
              <span className="block h-4 shrink-0 rounded-r-[4px]" style={{ width: `${(r.value / max) * FULL}%`, minWidth: r.value > 0 ? 3 : 0, backgroundColor: COLOR }} />
              {mark > 0 && <span aria-hidden className="absolute inset-y-0 w-px bg-(--color-text-primary) opacity-60" style={{ left: `${(mark / max) * FULL}%` }} />}
              <span className="relative pl-2 text-xs tabular-nums text-(--color-text-primary)">{r.shown}</span>
            </span>
          </>
        );
        const cls = "flex items-center gap-3 rounded-md px-1.5 hover:bg-(--color-surface-overlay)";
        return <li key={r.key} title={r.detail}>{r.href ? <Link href={r.href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
      })}
    </ul>
  );
}

/** Twelve little bars: how the period went (for a table row) */
export function Spark({ days }: { days: number[] }) {
  const n = Math.min(12, days.length), size = days.length / n;
  const v = Array.from({ length: n }, (_, i) => days.slice(Math.floor(i * size), Math.floor((i + 1) * size)).reduce((s, x) => s + x, 0));
  const max = Math.max(1, ...v);
  return (
    <svg width={n * 6} height={20} aria-hidden>
      {v.map((x, i) => {
        const h = x > 0 ? Math.max(2, (x / max) * 20) : 1;
        return <rect key={i} x={i * 6} y={20 - h} width={4} height={h} rx={1} fill={x > 0 ? COLOR : "var(--color-border-strong)"} />;
      })}
    </svg>
  );
}
