import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { competitionCountdown } from "@/lib/competition";
import { redirect } from "next/navigation";
import { isViewOnly } from "@/lib/access/read-only";
import Link from "next/link";
import { daysBetween, SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { robotFilter } from "@/lib/robot-filter";
import { RobotFilterSelect } from "@/components/RobotFilterSelect";
import { TasksTabBar } from "./TasksTabBar";
import { TodayProvider } from "@/components/TodayProvider";
import { teamDay } from "@/lib/projects-server";
import { KanbanView } from "./KanbanView";
import { ListView } from "./ListView";
import { SeasonProgressBar } from "./SeasonProgressBar";
import { PageHeader } from "@/components/PageHeader";
import { parseWho, scrumPeople, whoTaskWhere } from "@/lib/tasks/who";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; mine?: string; who?: string; task?: string }>;
}) {
  // ?task=<id> opens that task's card (links to /tasks/<id> land here)
  const { view = "kanban", mine, who: whoParam, task: openTaskId } = await searchParams;
  const who = parseWho(mine, whoParam);
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");

  const canEdit = session.user.roles.some((r) =>
    ["HEAD_MENTOR", "BUILD_LEAD"].includes(r)
  );

  const activeSeason = await prisma.season.findFirst({
    where:   { teamId: session.user.teamId, isActive: true },
    include: {
      competitionEvents: { select: { name: true, stage: true, stageNumber: true, startDate: true, endDate: true } },
      team:              { select: { timezone: true } },
    },
  });

  if (!activeSeason) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-8">
        <h1 className="text-h1 text-(--color-text-primary) mb-4">Tasks</h1>
        <div className="card">
          <p className="text-body text-(--color-text-secondary)">
            No active season.{" "}
            <Link href="/settings/season" className="text-(--color-secondary) hover:underline">
              Set up a season
            </Link>{" "}
            first.
          </p>
        </div>
      </div>
    );
  }

  // Only with more than one robot (src/lib/robot-filter.ts)
  const robots = await robotFilter(activeSeason.id);
  const activeRobotId = robots.robotId;

  const now = new Date();
  const kickoff = activeSeason.startDate; // the season's span, start to end
  const end = activeSeason.endDate;
  const daysToEnd = daysBetween(now, end);
  const totalBuildDays = daysBetween(kickoff, end);
  const nextComp = competitionCountdown(activeSeason.competitionEvents, now);
  const elapsed = daysBetween(kickoff, now);
  const buildProgress = Math.round(Math.min(Math.max((elapsed / totalBuildDays) * 100, 0), 100));

  // Full task fetch for all views + modal data
  const taskInclude = {
    assignees:     { select: { id: true, name: true } },
    prerequisites: { select: { id: true, name: true, status: true } },
    dependents:    { select: { id: true, name: true, status: true, autoSchedule: true } },
    robot:         { select: { id: true, displayName: true } },
    // A task with no due date of its own is due with its project
    project:       { select: { id: true, name: true, dueDate: true, health: true } },
  } as const;
  const tasks = await prisma.task.findMany({
    where: {
      seasonId: activeSeason.id,
      ...(activeRobotId ? { OR: [{ robotId: activeRobotId }, { robotId: null }] } : {}),
      ...whoTaskWhere(who, session.user.id),
    },
    include: taskInclude,
    orderBy: [{ priority: "asc" }, { dueDate: "asc" }],
  });

  const [allMembers, allRobots, openProjects, people] = await Promise.all([
    prisma.user.findMany({
      where: { teamId: session.user.teamId, status: "ACTIVE" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.robot.findMany({
      where: { season: { teamId: session.user.teamId, isActive: true }, archived: false },
      select: { id: true, displayName: true },
    }),
    // The season's open projects: for the Project picker, the filter and the status counts
    prisma.project.findMany({
      where:   { seasonId: activeSeason.id, completedAt: null },
      select:  { id: true, name: true, dueDate: true, subTeam: true, robotId: true, health: true },
      orderBy: [{ dueDate: "asc" }, { name: "asc" }],
    }),
    scrumPeople(session.user.teamId),
  ]);
  const projectOptions = openProjects.map((p) => ({
    id: p.id, name: p.name, dueDate: p.dueDate.toISOString(), subTeam: p.subTeam, robotId: p.robotId,
  }));
  const projectStats = { ON_TRACK: 0, AT_RISK: 0, OFF_TRACK: 0 };
  for (const p of openProjects) projectStats[p.health]++;

  // Serialize for client components
  const serialize = (t: (typeof tasks)[number]) => ({
    id:                   t.id,
    name:                 t.name,
    details:              t.details,
    status:               t.status,
    priority:             t.priority,
    subTeam:              t.subTeam,
    startDate:            t.startDate?.toISOString() ?? null,
    dueDate:              t.dueDate?.toISOString() ?? null,
    autoSchedule:         t.autoSchedule,
    durationDays:         t.durationDays,
    lagDays:              t.lagDays,
    estimatedHours:       t.estimatedHours,
    actualHours:          t.actualHours,
    isMilestone:          t.isMilestone,
    designReviewRequired: t.designReviewRequired,
    designReviewStatus:   t.designReviewStatus,
    blockersNotes:        t.blockersNotes,
    completionDate:       t.completionDate?.toISOString() ?? null,
    assignees:            t.assignees,
    prerequisites:        t.prerequisites,
    dependents:           t.dependents,
    robot:                t.robot,
    project:              t.project ? { ...t.project, dueDate: t.project.dueDate.toISOString() } : null,
  });
  const serializedTasks = tasks.map(serialize);

  // The task to open: from the list, or loaded on its own when the filters hide it
  const openTask = openTaskId
    ? serializedTasks.find((t) => t.id === openTaskId)
      ?? await prisma.task.findFirst({ where: { id: openTaskId, seasonId: activeSeason.id }, include: taskInclude }).then((t) => (t ? serialize(t) : null))
    : null;

  // Every task in the season (not just the ones shown), for picking prerequisites and
  // working out dates from them
  const allTasksLite = (await prisma.task.findMany({
    where:   { seasonId: activeSeason.id },
    select:  { id: true, name: true, status: true, dueDate: true, project: { select: { dueDate: true } } },
    orderBy: { name: "asc" },
    // When each is due (its project's date when it has none) — what "after its prerequisites" counts from
  })).map((t) => ({ id: t.id, name: t.name, status: t.status, dueDate: (t.dueDate ?? t.project?.dueDate)?.toISOString() ?? null }));

  // Progress stats — always the whole season (ignores My tasks / robot filters) so the
  // header card is identical on the Kanban, List and Gantt views
  const allTaskStats = await prisma.task.findMany({
    where:  { seasonId: activeSeason.id, isTemplateTask: false },
    select: { status: true, subTeam: true },
  });
  const totalTasks = allTaskStats.length;
  const completeTasks = allTaskStats.filter((t) => t.status === "COMPLETE").length;

  const subteamStats: Record<string, { total: number; done: number }> = {};
  for (const opt of SUBTEAM_OPTIONS) {
    subteamStats[opt.value] = { total: 0, done: 0 };
  }
  for (const t of allTaskStats) {
    const st = t.subTeam ?? "OTHER";
    if (!subteamStats[st]) subteamStats[st] = { total: 0, done: 0 };
    subteamStats[st].total++;
    if (t.status === "COMPLETE") subteamStats[st].done++;
  }

  const kickoffStr = activeSeason.startDate.toISOString().split("T")[0];
  const endStr     = activeSeason.endDate.toISOString().split("T")[0];

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

      {/* Page header */}
      <PageHeader
        title="Tasks"
        help="tasks"
        subtitle={<>
          {activeSeason.name}
        </>}
        filters={<RobotFilterSelect robots={robots.robots} robotId={activeRobotId} />}
        items={[
          // The board and an 11-day timeline for a TV (refreshes itself)
          { kind: "link", place: "secondary", desktopOnly: true, icon: "tv", label: "Present on TV", href: "/tasks/present" },
          canEdit && { kind: "link", place: "secondary", label: "Templates", href: "/tasks/templates" },
          !isViewOnly(session.user.roles) && { kind: "link", place: "primary", label: "+ New task", href: "/tasks/new" },
        ]}
      />

      {/* Season progress bar */}
      <SeasonProgressBar
        kickoffDate={activeSeason.startDate.toISOString()}
        endDate={activeSeason.endDate.toISOString()}
        daysToEnd={daysToEnd}
        nextCompetition={nextComp}
        buildProgress={buildProgress}
        totalTasks={totalTasks}
        completeTasks={completeTasks}
        subteamStats={subteamStats}
        projectStats={projectStats}
      />

      {/* Tab bar */}
      <TasksTabBar people={people} />

      {/* View content — "overdue" goes by the team's calendar day */}
      <TodayProvider todayKey={teamDay(activeSeason.team.timezone).key}>
      {view === "list" ? (
        <ListView
          tasks={serializedTasks}
          allTasks={allTasksLite}
          allMembers={allMembers}
          allRobots={allRobots}
          projects={projectOptions}
          kickoffDate={kickoffStr}
          endDate={endStr}
          openTask={openTask}
        />
      ) : (
        <KanbanView
          tasks={serializedTasks}
          allTasks={allTasksLite}
          allMembers={allMembers}
          allRobots={allRobots}
          projects={projectOptions}
          kickoffDate={kickoffStr}
          endDate={endStr}
          canEdit={canEdit}
          openTask={openTask}
        />
      )}
      </TodayProvider>
    </div>
  );
}


