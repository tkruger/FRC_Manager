import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma, ProjectHealth, SubTeam, TaskStatus } from "@/generated/prisma";
import { robotFilter, WORKING_ROBOT_STATUSES } from "@/lib/robot-filter";
import { RobotFilterSelect } from "@/components/RobotFilterSelect";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { HealthBadge } from "@/components/projects/Health";
import { ownerWhere, teamDay } from "@/lib/projects-server";
import { canCreateProject, daysLeft, HEALTH_CONFIG, HEALTH_OPTIONS, projectHref, projectProgress, suggestHealth } from "@/lib/projects";
import { shortDate, SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { TasksTabBar } from "../TasksTabBar";
import { parseWho, scrumPeople } from "@/lib/tasks/who";
import { ProjectFormDialog } from "./ProjectForm";
import { NewProjectButton, ProjectFilters } from "./ProjectFilters";
import { leftText, NEW_PROJECT_ACTION, ProgressLine, SubTeamChip, SuggestionText, timeAgo } from "./parts";

const SUBTEAMS = new Set(SUBTEAM_OPTIONS.map((o) => o.value));

/** The season's projects: how each is going, when it's due and how much is done */
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ mine?: string; who?: string; subTeam?: string }>;
}) {
  const { mine, who: whoParam, subTeam: rawSubTeam } = await searchParams;
  const who = parseWho(mine, whoParam);
  // Mine, or (Scrum view) one person's: the projects they own, started or have tasks in
  const showMineOnly = who.kind === "me" || who.kind === "person";
  const subTeam = who.kind === "subTeam" ? who.subTeam : rawSubTeam && SUBTEAMS.has(rawSubTeam) ? (rawSubTeam as SubTeam) : null;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const me = session.user.id;
  const personId = who.kind === "person" ? who.id : me;
  const canCreate = canCreateProject(session.user.roles);

  const season = await prisma.season.findFirst({
    where:  { teamId: session.user.teamId, isActive: true },
    select: {
      id: true, name: true, team: { select: { timezone: true } },
      robots: { where: { archived: false }, select: { id: true, displayName: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!season) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-h1 text-(--color-text-primary) mb-4">Projects</h1>
        <div className="card">
          <p className="text-body text-(--color-text-secondary)">
            No active season.{" "}
            <Link href="/settings/season" className="text-(--color-secondary) hover:underline">Set up a season</Link> first.
          </p>
        </div>
      </div>
    );
  }

  // Only with more than one robot (src/lib/robot-filter.ts)
  const robots = await robotFilter(season.id);
  const robotId = robots.robotId;

  const filters: Prisma.ProjectWhereInput[] = [];
  if (subTeam) filters.push({ OR: [{ subTeam }, { tasks: { some: { subTeam } } }] });
  // Hide only projects for another robot being worked on (not one that's archived or done with)
  if (robotId) filters.push({
    OR: [
      { robotId }, { robotId: null }, { tasks: { some: { robotId } } },
      { robot: { OR: [{ archived: true }, { status: { notIn: WORKING_ROBOT_STATUSES } }] } },
    ],
  });
  // "Mine": projects I own, started, or have tasks in
  const mineFilter: Prisma.ProjectWhereInput = {
    OR: [{ ownerId: personId }, { createdById: personId }, { tasks: { some: { assignees: { some: { id: personId } } } } }],
  };

  const [projects, inSeason, everyones, members, people] = await Promise.all([
    prisma.project.findMany({
      where:  { seasonId: season.id, AND: showMineOnly ? [...filters, mineFilter] : filters },
      select: {
        id: true, name: true, health: true, healthNote: true, healthUpdatedAt: true,
        startDate: true, dueDate: true, createdAt: true, completedAt: true,
        owner:           { select: { name: true, deletedAt: true } },
        healthUpdatedBy: { select: { name: true } },
        tasks:           { select: { status: true, estimatedHours: true, startDate: true, subTeam: true } },
      },
      orderBy: [{ dueDate: "asc" }, { name: "asc" }],
    }),
    prisma.project.count({ where: { seasonId: season.id } }),
    // With "mine" on: how many the team has under the other filters, so the rest are never out of sight
    showMineOnly ? prisma.project.count({ where: { seasonId: season.id, AND: filters } }) : 0,
    canCreate
      ? prisma.user.findMany({ where: ownerWhere(session.user.teamId), select: { id: true, name: true }, orderBy: { name: "asc" } })
      : [],
    scrumPeople(session.user.teamId),
  ]);

  const personName = who.kind === "person" ? (people.find((p) => p.id === who.id)?.name ?? "This person") : null;
  const othersHidden = showMineOnly ? everyones - projects.length : 0;
  const showAllHref = `/tasks/projects?mine=0${subTeam ? `&subTeam=${subTeam}` : ""}`;

  // Days left and "past due" go by the team's calendar day
  const today = teamDay(season.team.timezone).noon;
  const open = projects.filter((p) => !p.completedAt);
  const done = projects
    .filter((p) => p.completedAt)
    .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime());

  // "4 on track · 2 at risk · 1 off track" (open projects)
  const counts = HEALTH_OPTIONS
    .map((h) => ({ h, n: open.filter((p) => p.health === h).length }))
    .filter((c) => c.n > 0);

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <PageHeader
        title="Projects"
        help="projects"
        subtitle={season.name}
        filters={<RobotFilterSelect robots={robots.robots} robotId={robotId} />}
        items={[canCreate && { kind: "action", place: "primary", label: "+ New project", action: NEW_PROJECT_ACTION }]}
      />

      <TasksTabBar people={people} />

      {inSeason === 0 ? (
        <EmptyState canCreate={canCreate} />
      ) : (
        <>
          <ProjectFilters subTeam={subTeam}>
            {counts.length > 0 && counts.map((c, i) => (
              <span key={c.h} className="whitespace-nowrap">
                {i > 0 && <span aria-hidden="true"> · </span>}
                <span className="font-medium" style={{ color: HEALTH_CONFIG[c.h].color }}>{c.n}</span> {HEALTH_CONFIG[c.h].label.toLowerCase()}
              </span>
            ))}
          </ProjectFilters>

          {projects.length === 0 ? (
            <div className="card text-center py-10 space-y-2">
              <p className="text-body text-(--color-text-primary)">
                {showMineOnly
                  ? (personName ? `${personName} doesn't own, didn't start and has no tasks in any projects here.` : "You don't own, started or have tasks in any projects here.")
                  : "No projects match these filters."}
              </p>
              {showMineOnly && othersHidden > 0 && (
                <p className="text-small text-(--color-text-secondary)">
                  The team has {othersHidden === 1 ? "1 other project" : `${othersHidden} other projects`}.
                </p>
              )}
              <p className="text-small text-(--color-text-secondary)">
                {showMineOnly && <><Link href={showAllHref} className="text-(--color-secondary) hover:underline">Show all projects</Link>{subTeam && " · "}</>}
                {subTeam && <Link href={showMineOnly ? "/tasks/projects" : "/tasks/projects?mine=0"} className="text-(--color-secondary) hover:underline">Every sub-team</Link>}
              </p>
            </div>
          ) : (
            <>
              {othersHidden > 0 && (
                <p className="text-small text-(--color-text-secondary)">
                  {personName ? `Showing ${personName}'s projects.` : "Showing your projects."}{" "}
                  <Link href={showAllHref} className="text-(--color-secondary) hover:underline">
                    Show all {projects.length + othersHidden}
                  </Link>
                </p>
              )}
              <Section title="Open" count={open.length} empty="Every project here is done.">
                {open.map((p) => <ProjectCard key={p.id} p={p} today={today} />)}
              </Section>
              {done.length > 0 && (
                <Section title="Done" count={done.length}>
                  {done.map((p) => <ProjectCard key={p.id} p={p} today={today} />)}
                </Section>
              )}
            </>
          )}
        </>
      )}

      {canCreate && (
        <ProjectFormDialog action={NEW_PROJECT_ACTION} members={members} robots={season.robots} meId={me} />
      )}
    </div>
  );
}

function Section({ title, count, empty, children }: { title: string; count: number; empty?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-h2 text-(--color-text-primary)">
        {title} <span className="text-base font-normal text-(--color-text-secondary)">{count}</span>
      </h2>
      {count === 0
        ? <p className="text-small text-(--color-text-secondary)">{empty}</p>
        : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>}
    </section>
  );
}

type ListProject = {
  id: string;
  name: string;
  health: ProjectHealth;
  healthNote: string | null;
  healthUpdatedAt: Date | null;
  startDate: Date | null;
  dueDate: Date;
  createdAt: Date;
  completedAt: Date | null;
  owner: { name: string; deletedAt: Date | null } | null;
  healthUpdatedBy: { name: string } | null;
  tasks: { status: TaskStatus; estimatedHours: number | null; startDate: Date | null; subTeam: string | null }[];
};

function ProjectCard({ p, today }: { p: ListProject; today: Date }) {
  const progress = projectProgress(p.tasks);
  const isDone = !!p.completedAt;
  const left = daysLeft(p.dueDate, today);
  const suggested = suggestHealth(p, p.tasks, today);
  const owner = p.owner ? (p.owner.deletedAt ? "Former member" : p.owner.name) : null;
  const subTeams = [...new Set(p.tasks.map((t) => t.subTeam).filter((s): s is string => !!s))]
    .sort((a, b) => SUBTEAM_OPTIONS.findIndex((o) => o.value === a) - SUBTEAM_OPTIONS.findIndex((o) => o.value === b));

  return (
    // The name's link covers the whole card
    <article className="card flex flex-col gap-3 transition-colors hover:border-(--color-primary)/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h3 text-(--color-text-primary) break-words">
            <Link href={projectHref(p.id)} className="hover:text-(--color-primary) after:absolute after:inset-0 after:z-10 after:content-['']">{p.name}</Link>
          </h3>
          <p className="text-small text-(--color-text-secondary)">{owner ?? "No owner"}</p>
        </div>
        {isDone ? <Badge variant="success" className="shrink-0">Done</Badge> : <HealthBadge health={p.health} className="shrink-0" />}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-(--color-text-secondary)">
        <span>Due <span className="font-medium text-(--color-text-primary)">{shortDate(p.dueDate)}</span></span>
        {!isDone && (left < 0
          ? <Badge variant="danger">Past due</Badge>
          : <span className={left <= 3 ? "text-(--color-warning)" : undefined}>· {leftText(left)}</span>)}
      </div>

      <ProgressLine {...progress} />

      {!isDone && (
        <div className="space-y-1">
          {p.healthNote && <p className="text-sm text-(--color-text-primary) line-clamp-2 break-words">“{p.healthNote}”</p>}
          <p className="text-small text-(--color-text-secondary)">
            {p.healthUpdatedAt
              ? <>Updated {timeAgo(p.healthUpdatedAt)}{p.healthUpdatedBy && <> by {p.healthUpdatedBy.name}</>}</>
              : "Status not updated yet"}
          </p>
          {suggested.health !== p.health && <SuggestionText suggested={suggested} />}
        </div>
      )}

      {subTeams.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-1.5">
          {subTeams.map((s) => <SubTeamChip key={s} value={s} />)}
        </div>
      )}
    </article>
  );
}

function EmptyState({ canCreate }: { canCreate: boolean }) {
  return (
    <div className="card max-w-2xl space-y-3">
      <h2 className="text-h2 text-(--color-text-primary)">No projects yet</h2>
      <p className="text-body text-(--color-text-secondary)">
        A project groups the tasks behind one piece of work — the intake, the drivetrain, the pit display — and gives
        them one due date. Its tasks don&apos;t each need a date: a task with none is due when the project is.
      </p>
      <p className="text-body text-(--color-text-secondary)">
        Each project has an owner who keeps its status up to date: <b className="font-medium" style={{ color: HEALTH_CONFIG.ON_TRACK.color }}>On track</b>,{" "}
        <b className="font-medium" style={{ color: HEALTH_CONFIG.AT_RISK.color }}>At risk</b> or{" "}
        <b className="font-medium" style={{ color: HEALTH_CONFIG.OFF_TRACK.color }}>Off track</b>. The app suggests one from how much is done, but a person decides.
      </p>
      {canCreate
        ? <div className="pt-1"><NewProjectButton /></div>
        : <p className="text-small text-(--color-text-secondary)">Projects the team starts will show here.</p>}
    </div>
  );
}
