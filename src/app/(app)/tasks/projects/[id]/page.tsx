import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isViewOnly } from "@/lib/access/read-only";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { HealthBadge } from "@/components/projects/Health";
import { Markdown } from "@/components/markdown/Markdown";
import { ChangeHistory } from "@/components/history/ChangeHistory";
import {
  canManageProject, daysLeft, effectiveDue, projectHref, projectProgress, suggestHealth, type ProjectPrompt,
} from "@/lib/projects";
import { PRIORITY_CONFIG, shortDate } from "@/lib/schedule-helpers";
import { DELETE_PROJECT_ACTION, EDIT_PROJECT_ACTION, leftText, PROJECT_DONE_ACTION, ProgressLine, subTeamLabel, timeAgo } from "../parts";
import { StatusCard } from "./StatusCard";
import { ProjectTasks, type ProjectTask } from "./ProjectTasks";
import { ownerWhere, teamDay } from "@/lib/projects-server";
import { FALLBACK_TIMEZONE, localParts } from "@/lib/notify/time";
import { ProjectActions } from "./ProjectActions";

const PRIORITY_ORDER = Object.keys(PRIORITY_CONFIG);
const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** A project: how it's going, its details and its tasks */
export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // ?status=1 (from a notification) is read by StatusCard
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const me = session.user.id;
  const roles = session.user.roles;

  const project = await prisma.project.findFirst({
    where:  { id, season: { teamId: session.user.teamId } },
    select: {
      id: true, seasonId: true, name: true, details: true, subTeam: true, robotId: true, ownerId: true,
      startDate: true, dueDate: true, createdAt: true, completedAt: true,
      health: true, healthNote: true, healthUpdatedAt: true,
      owner:           { select: { name: true, deletedAt: true } },
      healthUpdatedBy: { select: { name: true } },
      robot:           { select: { displayName: true } },
      season:          { select: { team: { select: { timezone: true } } } },
      tasks: {
        select: {
          id: true, name: true, status: true, priority: true, dueDate: true, startDate: true, estimatedHours: true,
          subTeam: true, isMilestone: true, assignees: { select: { id: true, name: true }, orderBy: { name: "asc" } },
        },
      },
    },
  });
  if (!project) notFound();

  const viewOnly = isViewOnly(roles);
  const canManage = canManageProject(roles, me, project.ownerId);
  const isDone = !!project.completedAt;

  const [members, owners, robots] = await Promise.all([
    // Who new tasks can be assigned to
    viewOnly
      ? []
      : prisma.user.findMany({ where: { teamId: session.user.teamId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // Who can own it: members who can update it — plus its current owner, so editing keeps them
    canManage
      ? prisma.user.findMany({
          where:   { OR: [ownerWhere(session.user.teamId), ...(project.ownerId ? [{ id: project.ownerId }] : [])] },
          select:  { id: true, name: true, status: true },
          orderBy: { name: "asc" },
        })
      : [],
    // Its robot too, even once archived
    canManage
      ? prisma.robot.findMany({
          where:   { seasonId: project.seasonId, OR: [{ archived: false }, ...(project.robotId ? [{ id: project.robotId }] : [])] },
          select:  { id: true, displayName: true, archived: true },
          orderBy: { createdAt: "asc" },
        })
      : [],
  ]);

  const now = new Date();
  // "Today" is the team's calendar day: days left, past due and overdue turn over at its midnight
  const tz = project.season.team.timezone;
  const today = teamDay(tz, now).noon;
  const progress = projectProgress(project.tasks);
  const suggested = suggestHealth(project, project.tasks, today);
  const left = daysLeft(project.dueDate, today);
  const owner = project.owner ? (project.owner.deletedAt ? "Former member" : project.owner.name) : null;

  const prompt: ProjectPrompt = {
    projectId:  project.id,
    name:       project.name,
    health:     project.health,
    healthNote: project.healthNote,
    done:       progress.done,
    total:      progress.total,
    suggested,
    allDone:    progress.total > 0 && progress.open === 0 && !isDone,
  };

  // Open tasks first, soonest due first (a task with no date is due with the project)
  const due = (t: (typeof project.tasks)[number]) => effectiveDue({ dueDate: t.dueDate, project })?.getTime() ?? Infinity;
  const tasks: ProjectTask[] = [...project.tasks]
    .sort((a, b) =>
      Number(a.status === "COMPLETE") - Number(b.status === "COMPLETE")
      || due(a) - due(b)
      || PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority)
      || a.name.localeCompare(b.name))
    .map((t) => ({
      id: t.id, name: t.name, status: t.status, dueDate: t.dueDate?.toISOString() ?? null,
      subTeam: t.subTeam, isMilestone: t.isMilestone, assignees: t.assignees,
    }));

  // "in Mechanical for Comp bot": what quick-added tasks start with
  const defaults = [project.subTeam && `in ${subTeamLabel(project.subTeam)}`, project.robot && `for ${project.robot.displayName}`].filter(Boolean).join(" ");

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <PageHeader
        breadcrumb={<>
          <Link href="/tasks" className="hover:text-(--color-primary)">Tasks</Link>
          <span className="mx-2">›</span>
          <Link href="/tasks/projects" className="hover:text-(--color-primary)">Projects</Link>
          <span className="mx-2">›</span>
          <span className="text-(--color-text-primary)">{project.name}</span>
        </>}
        title={project.name}
        help="projects"
        subtitle={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            {isDone ? <Badge variant="success">Done</Badge> : <HealthBadge health={project.health} />}
            <span>{owner ? <>Owner <span className="text-(--color-text-primary)">{owner}</span></> : "No owner"}</span>
            <span>
              Due <span className="font-medium text-(--color-text-primary)">{shortDate(project.dueDate)}</span>
              {!isDone && (left < 0
                ? <Badge variant="danger" className="ml-2">Past due</Badge>
                : <span className={left <= 3 ? "text-(--color-warning)" : undefined}> · {leftText(left)}</span>)}
            </span>
            {project.startDate && <span>{daysLeft(project.startDate, today) > 0 ? "Starts" : "Started"} {shortDate(project.startDate)}</span>}
          </div>
        }
        items={[
          canManage && { kind: "action", place: "secondary", icon: "edit", label: "Edit", action: EDIT_PROJECT_ACTION },
          canManage && { kind: "action", place: "secondary", icon: isDone ? "refresh" : "approve", label: isDone ? "Reopen" : "Mark done", action: PROJECT_DONE_ACTION },
          { kind: "share", place: "secondary", label: "Share", path: projectHref(project.id), title: project.name },
          canManage && { kind: "action", place: "menu", danger: true, label: "Delete project", action: DELETE_PROJECT_ACTION },
        ]}
      />

      <StatusCard
        prompt={prompt}
        canManage={canManage}
        openOnLoad={canManage && !isDone}
        updated={project.healthUpdatedAt
          ? `Updated ${timeAgo(project.healthUpdatedAt, now)}${project.healthUpdatedBy ? ` by ${project.healthUpdatedBy.name}` : ""}`
          : null}
        doneOn={project.completedAt ? shortDate(localParts(project.completedAt, tz || FALLBACK_TIMEZONE).dateKey) : null}
      >
        <ProgressLine {...progress} />
      </StatusCard>

      {project.details && (
        <section className="card space-y-2">
          <h2 className="text-h3 text-(--color-text-primary)">Details</h2>
          <Markdown>{project.details}</Markdown>
        </section>
      )}

      <ProjectTasks
        projectId={project.id}
        projectDue={project.dueDate.toISOString()}
        now={today.toISOString()}
        tasks={tasks}
        members={members}
        canEdit={!viewOnly}
        defaults={defaults || null}
      />

      <ChangeHistory entityType="project" entityId={project.id} />

      {canManage && (
        <ProjectActions
          project={{
            id: project.id, name: project.name, details: project.details, subTeam: project.subTeam, robotId: project.robotId,
            ownerId: project.ownerId, startDate: ymd(project.startDate), dueDate: ymd(project.dueDate)!,
          }}
          members={owners.map((o) => ({ id: o.id, name: o.status === "ACTIVE" ? o.name : `${o.name} (inactive)` }))}
          robots={robots.map((r) => ({ id: r.id, displayName: r.archived ? `${r.displayName} (archived)` : r.displayName }))}
          meId={me}
          taskCount={progress.total}
          openCount={progress.open}
          undatedCount={project.tasks.filter((t) => !t.dueDate).length}
          done={isDone}
        />
      )}
    </div>
  );
}
