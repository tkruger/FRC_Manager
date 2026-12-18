import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { competitionCountdown, designation, week0Date } from "@/lib/competition";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { robotFilter } from "@/lib/robot-filter";
import { RobotFilterSelect } from "@/components/RobotFilterSelect";
import { GanttClient, type GanttTask } from "./GanttClient";
import { TasksTabBar } from "../TasksTabBar";
import { SeasonProgressBar } from "../SeasonProgressBar";
import { daysBetween, SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { PageHeader } from "@/components/PageHeader";
import { kickoffOf } from "@/lib/competition";
import { HAS_DUE } from "@/lib/projects-server";
import { parseWho, scrumPeople, whoTaskWhere } from "@/lib/tasks/who";

export default async function GanttPage({ searchParams }: { searchParams: Promise<{ subTeam?: string; mine?: string; who?: string }> }) {
  const { subTeam, mine, who: whoParam } = await searchParams;
  const who = parseWho(mine, whoParam);
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");

  const activeSeason = await prisma.season.findFirst({
    where:   { teamId: session.user.teamId, isActive: true },
    include: { competitionEvents: { select: { name: true, stage: true, stageNumber: true, startDate: true, endDate: true } } },
  });
  if (!activeSeason) redirect("/settings/season");
  // Only with more than one robot (src/lib/robot-filter.ts)
  const robots = await robotFilter(activeSeason.id);
  const activeRobotId = robots.robotId;

  const [tasks, allTaskStats, people] = await Promise.all([
    prisma.task.findMany({
      where: {
        seasonId: activeSeason.id,
        ...(subTeam ? { subTeam: subTeam as any } : {}),
        ...(activeRobotId ? { OR: [{ robotId: activeRobotId }, { robotId: null }] } : {}),
        // At least one date of its own, or a project to take its due date from
        AND: [{ OR: [{ startDate: { not: null } }, HAS_DUE] }],
        ...whoTaskWhere(who, session.user.id),
      },
      include: {
        assignees: { select: { name: true } },
        project: {
          select: {
            id: true, name: true, startDate: true, dueDate: true,
            // Its earliest task start: where an undated task's bar begins when the project has no start
            tasks: { where: { startDate: { not: null } }, orderBy: { startDate: "asc" }, take: 1, select: { startDate: true } },
          },
        },
      },
      orderBy: [{ subTeam: "asc" }, { startDate: "asc" }],
    }),
    prisma.task.findMany({
      where: { seasonId: activeSeason.id },
      select: { status: true, subTeam: true },
    }),
    scrumPeople(session.user.teamId),
  ]);

  // Open projects by status, for the season card (as on Kanban and List)
  const projectStats = { ON_TRACK: 0, AT_RISK: 0, OFF_TRACK: 0 };
  for (const p of await prisma.project.findMany({ where: { seasonId: activeSeason.id, completedAt: null }, select: { health: true } })) projectStats[p.health]++;

  const DAY = 86_400_000;
  const ganttTasks: GanttTask[] = tasks.map((t) => {
    const p = t.project;
    // With no due date of its own, a task in a project is due on the project's
    const due = t.dueDate ?? p?.dueDate ?? null;
    // No dates at all: the project's start, else its earliest task's, else a week before it's due
    const projectStart = p && new Date(Math.min(
      (p.startDate ?? p.tasks[0]?.startDate ?? new Date(p.dueDate.getTime() - 7 * DAY)).getTime(),
      p.dueDate.getTime(),
    ));
    const start0 = t.startDate ?? (t.dueDate ? null : projectStart) ?? due;
    // A start after the project's due date (no date of its own): draw it on the due day
    const start = start0 && due && start0 > due ? due : start0;
    return {
      id:             t.id,
      name:           t.name,
      status:         t.status,
      priority:       t.priority,
      subTeam:        t.subTeam,
      // A task with only one date sits on that day (the query skips ones with no date and no project)
      startDate:      (start ?? due)!.toISOString(),
      dueDate:        (due ?? start)!.toISOString(),
      project:        p ? { id: p.id, name: p.name } : null,
      dueFromProject: !t.dueDate && !!p,
      startFromProject: !t.startDate && !t.dueDate && !!p,
      isMilestone:    t.isMilestone,
      details:        t.details,
      blockersNotes:  t.blockersNotes,
      estimatedHours: t.estimatedHours,
      actualHours:    t.actualHours,
      assignees:      t.assignees,
    };
  });

  // Key dates drawn as lines on the chart (days from kickoff): kickoff, Week 0 (the week
  // before Week 1 — its own event, or worked out), each competition and the season's end
  // Days from the season's start (the chart's day 0); the kickoff line is where kickoff falls
  const dayOf = (d: Date) => Math.round((d.getTime() - activeSeason.startDate.getTime()) / DAY);
  const kickoff = kickoffOf(activeSeason);
  const week0 = week0Date({ kickoffDate: kickoff, competitions: activeSeason.competitionEvents });
  const markers = [
    { day: dayOf(kickoff), label: "Kickoff", kind: "kickoff" as const },
    ...activeSeason.competitionEvents.map((c) => {
      const isWeek0 = c.stage === "WEEK" && c.stageNumber === 0;
      return { day: dayOf(c.startDate), label: isWeek0 ? "Week 0" : designation(c.stage, c.stageNumber), kind: isWeek0 ? "week0" as const : "competition" as const };
    }),
    ...(week0.source === "event" ? [] : [{ day: dayOf(week0.date), label: week0.source === "estimate" ? "Week 0 (est.)" : "Week 0", kind: "week0" as const }]),
    { day: dayOf(activeSeason.endDate), label: "Season end", kind: "end" as const },
  ].sort((a, b) => a.day - b.day);

  const totalDays = Math.round(
    (activeSeason.endDate.getTime() - activeSeason.startDate.getTime()) / 86_400_000
  ) + 1;

  const canEdit = session.user.roles.some((r) =>
    ["HEAD_MENTOR", "BUILD_LEAD"].includes(r)
  );

  const now = new Date();
  const daysToEnd = daysBetween(now, activeSeason.endDate);
  const nextComp = competitionCountdown(activeSeason.competitionEvents, now);
  const totalBuildDays = daysBetween(activeSeason.startDate, activeSeason.endDate);
  const elapsed = daysBetween(activeSeason.startDate, now);
  const buildProgress = Math.round(Math.min(Math.max((elapsed / totalBuildDays) * 100, 0), 100));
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

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <PageHeader
        title="Tasks"
        help="tasks"
        subtitle={activeSeason.name}
        filters={<RobotFilterSelect robots={robots.robots} robotId={activeRobotId} />}
        items={[{ kind: "link", place: "secondary", desktopOnly: true, icon: "tv", label: "Present on TV", href: "/tasks/present?show=timeline" }]}
      />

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

      <TasksTabBar people={people} />

      {ganttTasks.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-body text-(--color-text-secondary) mb-4">
            No tasks with dates yet. Give a task a start or due date, or add it to a project, to see it on the Gantt.
          </p>
          <Link href="/tasks/new"><Button size="sm">Create task</Button></Link>
        </div>
      ) : (
        <GanttClient
          tasks={ganttTasks}
          kickoffDate={activeSeason.startDate.toISOString()}
          endDate={activeSeason.endDate.toISOString()}
          seasonName={activeSeason.name}
          markers={markers}
        />
      )}
    </div>
  );
}






