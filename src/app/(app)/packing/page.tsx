import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { canEditLocations, canManagePacking, computePacking, itemsForSession, packItemTitle } from "@/lib/packing";
import { loadPackingPlan, planEntries } from "@/lib/packing-server";
import { loadLocationTree } from "@/lib/locations-server";
import { loadMoveTargets, loadPackLines, loadPartBoxItems, loadPickerData } from "@/components/packing/picker-data";
import { calendarDayKey, isValidTimezone, localParts, FALLBACK_TIMEZONE } from "@/lib/notify/time";
import { StartPacking } from "./StartPacking";
import { LooseItems } from "./LooseItems";
import { NewContainerDialog } from "./NewContainerDialog";
import { ContainerBoard } from "./ContainerBoard";
import { PackChecklist, buildChecklist } from "@/components/packing/PackChecklist";

/** "Mar 6" */
function dayLabel(d: Date) {
  return new Date(`${calendarDayKey(d)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const SPACE_WORDS: Record<string, string> = { TRAVELS_TO_COMPETITION: "Travels to competitions", COMPETITION_ONLY: "Competition only" };

/**
 * The Packing tab: what's being packed now, the toolboxes and totes that go to every competition
 * (and what's in them), loose items, tools set to travel that nothing packs, and past packing.
 */
export default async function PackingPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const { for: forCompetition } = await searchParams;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;
  const manager = canManagePacking(session.user.roles);
  const editor = canEditLocations(session.user.roles);

  const [team, containers, plan, competitions, sessions, tools, history, looseLines, picker, moveTargets] = await Promise.all([
    prisma.team.findUnique({ where: { id: teamId }, select: { timezone: true } }),
    loadLocationTree(prisma, teamId, { travelsOnly: true }),
    loadPackingPlan(prisma, teamId),
    prisma.competitionEvent.findMany({
      where:   { season: { teamId, isActive: true } },
      orderBy: { startDate: "asc" },
      select:  { id: true, name: true, startDate: true, endDate: true },
    }),
    prisma.packSession.findMany({
      where:   { teamId },
      orderBy: { startedAt: "desc" },
      take:    20,
      select:  {
        id: true, competitionId: true, finishedAt: true,
        competition: { select: { name: true, startDate: true } },
        startedBy:   { select: { name: true } },
        entries:     { select: { id: true, itemId: true, toolId: true, count: true, locationId: true, tool: { select: { groupId: true } } } },
      },
    }),
    // Tools set to go to competitions, for "Check these"
    prisma.tool.findMany({
      where:   { teamId, retired: false, space: { in: ["TRAVELS_TO_COMPETITION", "COMPETITION_ONLY"] } },
      select:  {
        id: true, groupId: true, assetTag: true, space: true, homeLocation: true, homeLocationId: true,
        group: { select: { name: true } },
      },
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
    }),
    // Every line ever, to score past packing against the list as it was when it finished
    prisma.packListItem.findMany({
      where:  { teamId },
      select: { id: true, kind: true, toolGroupId: true, toolId: true, locationId: true, quantity: true, createdAt: true, archivedAt: true },
    }),
    loadPackLines(prisma, teamId, [null]),
    editor ? loadPickerData(prisma, teamId) : Promise.resolve(null),
    editor ? loadMoveTargets(prisma, teamId) : Promise.resolve([]),
  ]);
  const partBoxItems = await loadPartBoxItems(prisma, teamId, looseLines.flatMap((l) => (l.subcategoryId ? [l.subcategoryId] : [])));

  // ── The plan ──
  const byId = new Map(plan.locations.map((l) => [l.id, l]));
  const travels = (locationId: string | null) => {
    if (!locationId) return false;
    const l = byId.get(locationId);
    const c = l?.parentId ? byId.get(l.parentId) : l;
    return !!c?.travels;
  };
  const counted = plan.lines.filter((l) => l.locationId === null || travels(l.locationId));
  const planned = computePacking(plan.locations, plan.lines, plan.tools, []);
  const needs: Record<string, number> = {};
  for (const [k, v] of planned.byLocation) needs[k] = v.need;

  // ── Check these: tools set to travel that nothing packs ──
  const exactTools = new Set(counted.filter((l) => l.kind === "TOOL" && l.toolId).map((l) => l.toolId!));
  const groupsPlanned = new Set(counted.filter((l) => l.kind === "TOOL_GROUP" && l.toolGroupId).map((l) => l.toolGroupId!));
  const unplanned = tools.filter((t) => !travels(t.homeLocationId) && !exactTools.has(t.id) && !groupsPlanned.has(t.groupId));

  // ── Packing sessions ──
  const tz = isValidTimezone(team?.timezone) ? team!.timezone! : FALLBACK_TIMEZONE;
  const today = localParts(new Date(), tz).dateKey;
  const open = sessions.filter((s) => !s.finishedAt);
  const done = sessions.filter((s) => s.finishedAt);
  const openByComp = new Map(open.map((s) => [s.competitionId, s.id]));
  const progress = (s: (typeof sessions)[number]) => s.finishedAt
    ? computePacking(plan.locations, itemsForSession(history, s), plan.tools, planEntries(s.entries))
    : computePacking(plan.locations, plan.lines, plan.tools, planEntries(s.entries));

  function sessionRow(s: (typeof sessions)[number]) {
    const p = progress(s);
    const pct = p.needed ? Math.round((p.packed / p.needed) * 100) : 0;
    return (
      <li key={s.id}>
        <Link href={`/packing/${s.id}`} className="block px-4 py-3 hover:bg-(--color-row-hover-link)">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-(--color-text-primary)">{s.competition.name}</p>
              <p className="text-small text-(--color-text-secondary)">
                {dayLabel(s.competition.startDate)} · started by {s.startedBy?.name ?? "someone"}
                {s.finishedAt ? ` · finished ${s.finishedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz })}` : ""}
              </p>
            </div>
            <Badge variant={p.done ? "success" : s.finishedAt ? "neutral" : "warning"}>{p.packed} of {p.needed} packed</Badge>
          </div>
          {!s.finishedAt && (
            <div className="mt-2 h-1.5 rounded-full bg-(--color-surface-overlay) overflow-hidden" role="progressbar"
              aria-label={`${s.competition.name} packing`} aria-valuemin={0} aria-valuemax={p.needed} aria-valuenow={p.packed}>
              <div className={`h-full rounded-full ${p.done ? "bg-(--color-success)" : "bg-(--color-primary)"}`} style={{ width: `${pct}%` }} />
            </div>
          )}
        </Link>
      </li>
    );
  }

  const nothingPlanned = containers.length === 0 && looseLines.length === 0;
  const checklist = buildChecklist(
    plan.locations,
    plan.lines.map((l) => ({ id: l.id, kind: l.kind, locationId: l.locationId, quantity: l.quantity, title: packItemTitle(l), notes: l.notes })),
    plan.tools.map((t) => ({ id: t.id, groupId: t.groupId, homeLocationId: t.homeLocationId, name: t.group.name, assetTag: t.assetTag })),
    planned,
  );

  return (
    <>
    {/* Printing gives a blank checklist laid out like the toolboxes */}
    <PackChecklist title="Packing checklist" subtitle="What goes to every competition" checklist={checklist} showState={false} />
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 print:hidden">
      <PageHeader
        title="Packing"
        help="packing"
        subtitle="The toolboxes, totes and everything else that goes to every competition."
        items={[
          editor && { kind: "action", place: "primary", icon: "plus", label: "Toolbox", action: "packing:new-toolbox" },
          editor && { kind: "action", place: "secondary", icon: "plus", label: "Tote", action: "packing:new-tote" },
          !nothingPlanned && { kind: "print", pdf: { packingChecklist: null }, place: "secondary", icon: "print", label: "Print checklist" },
          { kind: "link", place: "menu", label: "Scan a tool or location", href: "/tools/scan" },
          { kind: "link", place: "menu", label: "All locations", href: "/tools/locations" },
        ]}
        actions={editor && <NewContainerDialog />}
      />

      {/* Packing now */}
      <section className="space-y-3" aria-labelledby="packing-now">
        <h2 id="packing-now" className="text-h2 text-(--color-text-primary)">Packing now</h2>
        {open.length > 0 ? (
          <ul className="card p-0 divide-y divide-(--color-border)">{open.map(sessionRow)}</ul>
        ) : (
          <p className="text-body text-(--color-text-secondary)">
            Nothing is being packed right now.{!manager && " Team Leadership or a Head Mentor starts packing for an event, then anyone can help."}
          </p>
        )}
        {manager && (
          <StartPacking
            disabled={planned.needed === 0}
            initialId={forCompetition ?? null}
            competitions={competitions.map((c) => ({
              id: c.id,
              label: `${c.name} — ${dayLabel(c.startDate)}${calendarDayKey(c.endDate) < today ? " (past)" : ""}`,
              openSessionId: openByComp.get(c.id) ?? null,
              upcoming: calendarDayKey(c.endDate) >= today,
            }))}
          />
        )}
      </section>

      {nothingPlanned && (
        <div className="card space-y-2 border-l-4 border-l-(--color-primary)">
          <p className="text-h3 text-(--color-text-primary)">Plan what goes to competitions</p>
          <ol className="list-decimal space-y-1 pl-5 text-body text-(--color-text-secondary)">
            <li>Build your toolboxes (with their drawers) and totes.</li>
            <li>Open a drawer and pick the tools that live in it. For a tote, pick tools, part boxes and anything else that goes in.</li>
            <li>When an event comes up, start packing for it. Anyone can help by scanning, ticking, or saying a whole drawer is all here.</li>
          </ol>
          {!editor && <p className="text-small text-(--color-text-secondary)">Tool managers (Inventory Admins, Build Leads, Team Leadership and Head Mentors) build the toolboxes and totes.</p>}
        </div>
      )}

      {/* The containers */}
      <section className="space-y-3" aria-labelledby="containers">
        <div>
          <h2 id="containers" className="text-h2 text-(--color-text-primary)">Toolboxes and totes</h2>
          <p className="text-small text-(--color-text-secondary)">
            Tools that live in a drawer go with the toolbox. Open one to see what&apos;s in it{editor ? " or change it" : ""}.
          </p>
        </div>
        {containers.length > 0 ? (
          <ContainerBoard containers={containers} needs={needs} />
        ) : (
          <div className="card text-center py-6 text-body text-(--color-text-secondary)">
            No toolboxes or totes go to competitions yet.
            {editor
              ? " Add one with + Toolbox or + Tote, or open a place under All locations and say it goes to competitions."
              : ""}
          </div>
        )}
      </section>

      {/* Loose items */}
      <section className="space-y-3" aria-labelledby="loose">
        <div>
          <h2 id="loose" className="text-h2 text-(--color-text-primary)">Loose items</h2>
          <p className="text-small text-(--color-text-secondary)">Things that travel on their own, in no toolbox or tote.</p>
        </div>
        <LooseItems lines={looseLines} canEdit={editor} picker={picker} moveTargets={moveTargets} partBoxItems={partBoxItems} />
      </section>

      {/* Tools set to travel that nothing packs */}
      {unplanned.length > 0 && (
        <section className="space-y-3" aria-labelledby="check-these">
          <div>
            <h2 id="check-these" className="text-h2 text-(--color-text-primary)">Check these</h2>
            <p className="text-small text-(--color-text-secondary)">
              These tools are set to go to competitions, but they don&apos;t live in a toolbox or tote that travels and aren&apos;t on the pack list.
              {editor ? " Give each one a drawer, add it to a tote, or change where it's used." : ""}
            </p>
          </div>
          <ul className="card p-0 divide-y divide-(--color-border) border-l-4 border-l-(--color-warning)">
            {unplanned.map((t) => (
              <li key={t.id}>
                <Link href={`/tools/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 hover:bg-(--color-row-hover-link)">
                  <span className="min-w-0 flex-1 text-sm font-medium text-(--color-text-primary)">
                    {t.group.name} <span className="font-mono text-xs text-(--color-secondary)">{t.assetTag ?? "no tag"}</span>
                  </span>
                  <span className="text-small text-(--color-text-secondary)">
                    {SPACE_WORDS[t.space]} · {t.homeLocation ? `lives in ${t.homeLocation}` : "no home set"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section className="space-y-3" aria-labelledby="past">
          <h2 id="past" className="text-h2 text-(--color-text-primary)">Past packing</h2>
          <ul className="card p-0 divide-y divide-(--color-border)">{done.map(sessionRow)}</ul>
        </section>
      )}
    </div>
    </>
  );
}
