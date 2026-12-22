"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { AREAS, PERIODS, RECORD_TYPES, median, perPerson, type StatsData, type TeamStats } from "@/lib/platform-stats-types";
import { ActivityChart, RankedBars, Spark, ago, day, num, one, pct } from "./StatsCharts";

const PERIOD_LABEL: Record<number, string> = { 7: "7 days", 30: "30 days", 90: "90 days", 365: "Year" };
const href = (days: number, team: number | null) => `/settings/admin/stats?days=${days}${team !== null ? `&team=${team}` : ""}`;
const pill = (on: boolean) => cn("rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
  on ? "bg-(--color-secondary)/20 text-(--color-text-primary)" : "text-(--color-text-secondary) hover:text-(--color-text-primary)");
const PILLS = "inline-flex flex-wrap gap-1 rounded-lg border border-(--color-border) p-1";
const TH = "whitespace-nowrap px-3 py-2 font-medium";
const TD = "whitespace-nowrap px-3 py-2 text-right tabular-nums";
const HEAD = "border-b border-(--color-border) text-(--color-text-secondary)";
const STICKY = "sticky left-0 bg-(--color-surface) px-3 py-2 text-left";

export function StatsClient({ data, teamNumber }: { data: StatsData; teamNumber: number | null }) {
  const team = teamNumber === null ? null : data.teams.find((t) => t.number === teamNumber) ?? null;
  return (
    <div className="space-y-6">
      <nav aria-label="Period" className={PILLS}>
        {PERIODS.map((p) => (
          <Link key={p} href={href(p, teamNumber)} aria-current={p === data.period ? "page" : undefined} className={pill(p === data.period)} scroll={false}>{PERIOD_LABEL[p]}</Link>
        ))}
      </nav>
      {team ? <TeamView data={data} team={team} /> : <AllTeams data={data} />}
      <p className="text-small text-(--color-text-secondary)">
        <b>Actions</b> are changes people made (tasks, orders, meetings, members, the budget and so on), tool checkouts and returns, tools
        and inventory added, packing, and reports. Many tools or items added in the same minute count once. <b>Active people</b> did
        something or opened the app. Opening the app {data.visitsSince ? `has been recorded since ${day(data.visitsSince, true)}` : "is recorded from now on"};
        before that, only people who changed something count. Days are in UTC.
      </p>
    </div>
  );
}

function Tile({ label, value, sub, now, before, period }: { label: string; value: string; sub?: string; now?: number; before?: number; period: number }) {
  const diff = now !== undefined && before !== undefined && before > 0 ? Math.round(((now - before) / before) * 100) : null;
  return (
    <div className="card space-y-1">
      <p className="text-small text-(--color-text-secondary)">{label}</p>
      <p className="text-2xl font-semibold text-(--color-text-primary)">{value}</p>
      {sub && <p className="text-small text-(--color-text-secondary)">{sub}</p>}
      {diff !== null && (
        <p className="text-small text-(--color-text-secondary)">
          <span className="font-medium text-(--color-text-primary)">{diff > 0 ? "▲ " : diff < 0 ? "▼ " : ""}{num(Math.abs(diff))}%</span> vs the {period} days before
        </p>
      )}
    </div>
  );
}

// ── Every team ──────────────────────────────────────────────────────────────

const METRICS = [
  { key: "per",    tab: "Per person", label: "Actions per person", note: "actions in the period ÷ approved members", value: (t: TeamStats) => perPerson(t.actions, t), show: (t: TeamStats) => one(perPerson(t.actions, t)) },
  { key: "active", tab: "% active",   label: "Share of people active", note: "members who did something or opened the app", value: (t: TeamStats) => pct(t.active, t.members), show: (t: TeamStats) => `${pct(t.active, t.members)}%` },
  { key: "total",  tab: "Total",      label: "Total actions", note: "not adjusted for team size", value: (t: TeamStats) => t.actions, show: (t: TeamStats) => num(t.actions) },
] as const;

type SortKey = "number" | "members" | "active" | "actions" | "per" | "last";
const SORT: Record<SortKey, (t: TeamStats) => number | string> = {
  number: (t) => t.number, members: (t) => t.members, active: (t) => (t.members ? t.active / t.members : 0),
  actions: (t) => t.actions, per: (t) => perPerson(t.actions, t), last: (t) => t.last ?? "",
};
const TOP = 20;

function AllTeams({ data }: { data: StatsData }) {
  const { teams, period, today } = data;
  const [metric, setMetric] = useState<(typeof METRICS)[number]["key"]>("per");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "actions", desc: true });
  const [each, setEach] = useState(false);

  if (teams.length === 0) return <div className="card text-body text-(--color-text-secondary)">No approved teams yet.</div>;

  const sum = (f: (t: TeamStats) => number) => teams.reduce((s, t) => s + f(t), 0);
  const inUse = teams.filter((t) => t.active > 0 || t.actions > 0).length;
  const members = sum((t) => t.members), active = sum((t) => t.active), actions = sum((t) => t.actions);
  const m = METRICS.find((x) => x.key === metric)!;
  const ranked = [...teams].sort((a, b) => m.value(b) - m.value(a) || a.number - b.number);
  const by = SORT[sort.key];
  const rows = [...teams].sort((a, b) => {
    const x = by(a), y = by(b);
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1) || a.number - b.number;
  });

  const head = (key: SortKey, label: string, right = true) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined} className={cn(TH, right ? "text-right" : "text-left")}>
      <button type="button" className="hover:text-(--color-text-primary)" onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "number" }))}>
        {label}{sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Teams using it" value={`${num(inUse)} of ${num(teams.length)}`} period={period} />
        <Tile label="Active people" value={num(active)} sub={`${pct(active, members)}% of ${num(members)} members`} now={active} before={sum((t) => t.activeBefore)} period={period} />
        <Tile label="Actions" value={num(actions)} now={actions} before={sum((t) => t.actionsBefore)} period={period} />
        <Tile label="Actions per person" value={one(members ? actions / members : 0)} sub={`Middle team: ${one(median(teams.map((t) => perPerson(t.actions, t))))}`} period={period} />
      </div>

      <ActivityChart dayKeys={data.dayKeys} days={data.dayKeys.map((_, i) => sum((t) => t.days[i]))} />

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-h3 text-(--color-text-primary)">Teams compared</h2>
            <p className="text-small text-(--color-text-secondary)">{m.label}: {m.note}. The vertical line is the middle team.</p>
          </div>
          <div role="group" aria-label="Compare by" className={PILLS}>
            {METRICS.map((x) => <button key={x.key} type="button" aria-pressed={x.key === metric} onClick={() => setMetric(x.key)} className={pill(x.key === metric)}>{x.tab}</button>)}
          </div>
        </div>
        <RankedBars
          mark={median(teams.map(m.value))} max={metric === "active" ? 100 : undefined}
          rows={ranked.slice(0, TOP).map((t) => ({
            key: String(t.number), label: `Team ${t.number}`, value: m.value(t), shown: m.show(t), href: href(period, t.number),
            detail: `${t.name}: ${num(t.actions)} actions, ${t.active} of ${t.members} people active`,
          }))}
        />
        {ranked.length > TOP && <p className="text-small text-(--color-text-secondary)">The top {TOP}. Every team is in the table below.</p>}
      </section>

      <section className="card space-y-3 p-0">
        <h2 className="px-5 pt-5 text-h3 text-(--color-text-primary)">Activity by team</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={HEAD}>
              <tr>
                {head("number", "Team", false)}{head("members", "Members")}{head("active", "Active")}{head("actions", "Actions")}{head("per", "Per person")}
                <th scope="col" className={cn(TH, "text-left")}>Trend</th>{head("last", "Last used")}
              </tr>
            </thead>
            <tbody className="divide-y divide-(--color-border)">
              {rows.map((t) => (
                <tr key={t.number} className="hover:bg-(--color-surface-overlay)">
                  <td className="px-3 py-2">
                    <Link href={href(period, t.number)} className="font-medium text-(--color-secondary) hover:underline">{t.number}</Link>
                    <span className="ml-2 text-(--color-text-secondary)">{t.name}</span>
                  </td>
                  <td className={TD}>{num(t.members)}</td>
                  <td className={TD}>{num(t.active)} <span className="text-(--color-text-secondary)">({pct(t.active, t.members)}%)</span></td>
                  <td className={TD}>{num(t.actions)}</td>
                  <td className={TD}>{one(perPerson(t.actions, t))}</td>
                  <td className="px-3 py-2"><Spark days={t.days} /></td>
                  <td className={TD}>{ago(t.last, today)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card space-y-3 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
          <div>
            <h2 className="text-h3 text-(--color-text-primary)">Records by team</h2>
            <p className="text-small text-(--color-text-secondary)">Everything there is now, whatever the period{each ? ", divided by approved members" : ""}.</p>
          </div>
          <div role="group" aria-label="Show records" className={PILLS}>
            <button type="button" aria-pressed={!each} onClick={() => setEach(false)} className={pill(!each)}>Total</button>
            <button type="button" aria-pressed={each} onClick={() => setEach(true)} className={pill(each)}>Per person</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={HEAD}>
              <tr>
                <th scope="col" className={cn(STICKY, "font-medium")}>Team</th>
                <th scope="col" className={cn(TH, "text-right")}>Members</th>
                {RECORD_TYPES.map((r) => <th key={r.key} scope="col" className={cn(TH, "text-right")}>{r.label}</th>)}
                <th scope="col" className={cn(TH, "text-right")}>Files (MB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--color-border)">
              {teams.map((t) => (
                <tr key={t.number}>
                  <th scope="row" className={STICKY}><Link href={href(period, t.number)} className="font-medium text-(--color-secondary) hover:underline">{t.number}</Link></th>
                  <td className={TD}>{num(t.members)}</td>
                  {RECORD_TYPES.map((r) => {
                    const n = t.records[r.key];
                    return <td key={r.key} className={cn(TD, n === 0 && "text-(--color-text-disabled)")}>{each ? one(perPerson(n, t)) : num(n)}</td>;
                  })}
                  <td className={TD}>{one(t.storageBytes / 1_048_576)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <th scope="row" className={cn(STICKY, "whitespace-nowrap")}>{each ? "Middle team" : "All teams"}</th>
                <td className={TD}>{each ? one(median(teams.map((t) => t.members))) : num(members)}</td>
                {RECORD_TYPES.map((r) => <td key={r.key} className={TD}>{each ? one(median(teams.map((t) => perPerson(t.records[r.key], t)))) : num(sum((t) => t.records[r.key]))}</td>)}
                <td className={TD}>{one((each ? median(teams.map((t) => t.storageBytes)) : sum((t) => t.storageBytes)) / 1_048_576)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ── One team ────────────────────────────────────────────────────────────────

function TeamView({ data, team: t }: { data: StatsData; team: TeamStats }) {
  const { teams, period, today } = data;
  const mid = (f: (x: TeamStats) => number) => median(teams.map(f));
  const areas = AREAS.map((a) => ({ ...a, n: t.areas[a.key] })).filter((a) => a.n > 0).sort((a, b) => b.n - a.n);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Active people" value={`${num(t.active)} of ${num(t.members)}`} sub={`${pct(t.active, t.members)}% · middle team ${Math.round(mid((x) => pct(x.active, x.members)))}%`} now={t.active} before={t.activeBefore} period={period} />
        <Tile label="Actions" value={num(t.actions)} now={t.actions} before={t.actionsBefore} period={period} />
        <Tile label="Actions per person" value={one(perPerson(t.actions, t))} sub={`Middle team: ${one(mid((x) => perPerson(x.actions, x)))}`} period={period} />
        <Tile label="Last used" value={ago(t.last, today)} sub={`On FRC Manager since ${day(t.joined, true)}`} period={period} />
      </div>
      <ActivityChart dayKeys={data.dayKeys} days={t.days} />
      <section className="card space-y-3">
        <h2 className="text-h3 text-(--color-text-primary)">What they used it for</h2>
        {areas.length === 0
          ? <p className="text-small text-(--color-text-secondary)">Nothing in this period.</p>
          : <RankedBars rows={areas.map((a) => ({ key: a.key, label: a.label, value: a.n, shown: num(a.n), detail: `${a.label}: ${num(a.n)} actions (${pct(a.n, t.actions)}%)` }))} />}
      </section>
      <section className="card space-y-3 p-0">
        <div className="px-5 pt-5">
          <h2 className="text-h3 text-(--color-text-primary)">Records</h2>
          <p className="text-small text-(--color-text-secondary)">Everything there is now, and how much that is per approved member next to the middle team.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className={HEAD}>
              <tr>
                <th scope="col" className="px-5 py-2 text-left font-medium">Type</th><th scope="col" className={cn(TH, "text-right")}>Total</th>
                <th scope="col" className={cn(TH, "text-right")}>Per person</th><th scope="col" className={cn(TH, "pr-5 text-right")}>Middle team</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-(--color-border)">
              {RECORD_TYPES.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="px-5 py-2 text-left font-normal">{r.label}</th>
                  <td className={TD}>{num(t.records[r.key])}</td>
                  <td className={TD}>{one(perPerson(t.records[r.key], t))}</td>
                  <td className={cn(TD, "pr-5 text-(--color-text-secondary)")}>{one(mid((x) => perPerson(x.records[r.key], x)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
