"use server";

// Projects: create and edit them, set how they're going, and move tasks in and out.
// A project's owner and the leads (Head Mentor, Team Leadership, Build Lead) manage it;
// anyone who can edit tasks can add tasks to it or take them out (as with any task edit).

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { plainArgs, plainObject } from "@/lib/action-args";
import { isViewOnly } from "@/lib/access/read-only";
import { ownerWhere } from "@/lib/projects-server";
import { notifyUsers } from "@/lib/notify/deliver";
import * as notify from "@/lib/notify/events";
import { rescheduleAfter } from "@/lib/task-schedule";
import { canCreateProject, canManageProject, HEALTH_OPTIONS, projectHref } from "@/lib/projects";
import type { ProjectHealth, SubTeam, TaskStatus } from "@/generated/prisma";

type Result = { success: true; message?: string } | { success: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SUBTEAMS = ["MECHANICAL", "ELECTRICAL", "PROGRAMMING", "DRIVE_TEAM", "STRATEGY", "DESIGN", "OUTREACH", "OPERATIONS"] as const;

const ProjectSchema = z.object({
  name:      z.string().trim().min(1, "Name the project").max(200, "Keep the name under 200 characters"),
  details:   z.string().max(20000).optional().nullable(),
  subTeam:   z.enum(SUBTEAMS).optional().nullable().or(z.literal("")),
  robotId:   z.string().max(100).optional().nullable(),
  ownerId:   z.string().max(100).optional().nullable(),
  startDate: z.string().regex(DATE).optional().nullable().or(z.literal("")),
  dueDate:   z.string({ error: "Pick a due date" }).regex(DATE, "Pick a due date"),
});
export type ProjectInput = z.input<typeof ProjectSchema>;

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

function refresh(projectId?: string) {
  revalidatePath("/tasks", "layout");
  revalidatePath("/dashboard");
  if (projectId) revalidatePath(projectHref(projectId));
}

async function me() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return { id: session.user.id, teamId: session.user.teamId, roles: session.user.roles as string[] };
}

/** The project if it belongs to the caller's team */
function teamProject(id: string, teamId: string) {
  return prisma.project.findFirst({
    where:  { id, season: { teamId } },
    select: { id: true, name: true, seasonId: true, ownerId: true, subTeam: true, robotId: true, completedAt: true },
  });
}

/**
 * Clean the form's fields, keeping only an owner and robot from this team. An edit keeps the
 * project's current owner and robot as they are, even if the owner is now inactive or the
 * robot archived (the form still shows them).
 */
async function cleanInput(input: ProjectInput, teamId: string, seasonId: string, current?: { ownerId: string | null; robotId: string | null }) {
  const parsed = ProjectSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the project's details." } as const;
  const d = parsed.data;
  const start = d.startDate ? day(d.startDate) : null;
  const due = day(d.dueDate);
  if (start && start > due) return { error: "The start date is after the due date." } as const;
  const keepOwner = !!d.ownerId && d.ownerId === current?.ownerId;
  const keepRobot = !!d.robotId && d.robotId === current?.robotId;
  const [owner, robot] = await Promise.all([
    keepOwner ? { id: d.ownerId! } : d.ownerId ? prisma.user.findFirst({ where: { id: d.ownerId, ...ownerWhere(teamId) }, select: { id: true } }) : null,
    keepRobot ? { id: d.robotId! } : d.robotId ? prisma.robot.findFirst({ where: { id: d.robotId, seasonId }, select: { id: true } }) : null,
  ]);
  if (d.ownerId && !owner) return { error: "Pick an owner who can update the project (not a view-only account)." } as const;
  return {
    data: {
      name:      d.name,
      details:   d.details?.replace(/\r\n?/g, "\n").trim().slice(0, 20000) || null,
      subTeam:   (d.subTeam || null) as SubTeam | null,
      robotId:   robot?.id ?? null,
      ownerId:   owner?.id ?? null,
      startDate: start,
      dueDate:   due,
    },
  } as const;
}

/** Tell someone they now own a project (not when they made themselves the owner) */
async function tellNewOwner(projectId: string, ownerId: string | null, actorId: string) {
  if (!ownerId || ownerId === actorId) return;
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { name: true, dueDate: true } });
  if (!p) return;
  await notifyUsers([ownerId], {
    topic: "tasks.assigned",
    type:  "TASK_ASSIGNED",
    title: `You own a project: ${p.name}`,
    body:  `Due ${p.dueDate.toISOString().slice(0, 10)}. Keep its status up to date as its tasks get done.`,
    url:   projectHref(projectId),
  }).catch((e) => console.error("[projects] owner notice", e));
}

export async function createProjectAction(
  input: ProjectInput,
  taskIds: string[] = [],
): Promise<{ success: true; projectId: string } | { success: false; error: string }> {
  plainObject(input);
  plainArgs(taskIds);
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  if (!canCreateProject(user.roles)) return { success: false, error: "Your account can't add projects." };
  const season = await prisma.season.findFirst({ where: { teamId: user.teamId, isActive: true }, select: { id: true } });
  if (!season) return { success: false, error: "There's no active season." };

  const clean = await cleanInput({ ...input, ownerId: input.ownerId || user.id }, user.teamId, season.id);
  if ("error" in clean) return { success: false, error: clean.error! };

  const project = await prisma.project.create({
    data:   { ...clean.data, seasonId: season.id, createdById: user.id },
    select: { id: true },
  });
  // "Group into a project": the picked tasks join it
  if (taskIds.length) {
    await prisma.task.updateMany({ where: { id: { in: taskIds }, seasonId: season.id }, data: { projectId: project.id } });
  }
  await tellNewOwner(project.id, clean.data.ownerId, user.id);
  refresh(project.id);
  return { success: true, projectId: project.id };
}

export async function updateProjectAction(projectId: string, input: ProjectInput): Promise<Result> {
  plainArgs(projectId);
  plainObject(input);
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  if (!canManageProject(user.roles, user.id, project.ownerId)) return { success: false, error: "Only the project's owner and the leads can edit it." };

  const clean = await cleanInput(input, user.teamId, project.seasonId, project);
  if ("error" in clean) return { success: false, error: clean.error! };
  const before = await prisma.project.findUnique({ where: { id: project.id }, select: { dueDate: true } });
  await prisma.project.update({ where: { id: project.id }, data: clean.data });
  // Tasks scheduled after one of its undated tasks follow the new due date
  if (before && before.dueDate.getTime() !== clean.data.dueDate.getTime()) {
    const undated = await prisma.task.findMany({ where: { projectId: project.id, dueDate: null }, select: { id: true } });
    await rescheduleAfter(project.seasonId, undated.map((t) => t.id));
  }
  if (clean.data.ownerId !== project.ownerId) await tellNewOwner(project.id, clean.data.ownerId, user.id);
  refresh(project.id);
  return { success: true, message: "Project saved." };
}

/** Delete a project. Its tasks stay (on their own), unless `deleteTasks` */
export async function deleteProjectAction(projectId: string, deleteTasks: boolean): Promise<Result> {
  plainArgs(projectId, deleteTasks);
  if (typeof deleteTasks !== "boolean") return { success: false, error: "Invalid input." };
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  if (!canManageProject(user.roles, user.id, project.ownerId)) return { success: false, error: "Only the project's owner and the leads can delete it." };

  if (deleteTasks) {
    const tasks = await prisma.task.findMany({ where: { projectId: project.id }, select: { id: true, dependents: { select: { id: true } } } });
    const ids = new Set(tasks.map((t) => t.id));
    await prisma.task.deleteMany({ where: { projectId: project.id } });
    // Tasks elsewhere that were scheduled after them now follow their other prerequisites
    const after = [...new Set(tasks.flatMap((t) => t.dependents.map((d) => d.id)))].filter((id) => !ids.has(id));
    await rescheduleAfter(project.seasonId, after);
  }
  // deleteMany: deleting it twice at once isn't an error
  await prisma.project.deleteMany({ where: { id: project.id } });
  refresh();
  return { success: true, message: deleteTasks ? "Project and its tasks deleted." : "Project deleted — its tasks are still on the board." };
}

/** On track / At risk / Off track, with an optional short note */
export async function setProjectHealthAction(projectId: string, health: ProjectHealth, note: string | null): Promise<Result> {
  plainArgs(projectId, health, note);
  if (note !== null && typeof note !== "string") return { success: false, error: "Invalid input." };
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  if (!HEALTH_OPTIONS.includes(health)) return { success: false, error: "Pick a status." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  if (!canManageProject(user.roles, user.id, project.ownerId)) return { success: false, error: "Only the project's owner and the leads can set its status." };

  const now = new Date();
  await prisma.project.update({
    where: { id: project.id },
    data:  { health, healthNote: note?.trim().slice(0, 300) || null, healthUpdatedAt: now, healthUpdatedById: user.id, healthAskedAt: now },
  });
  refresh(project.id);
  return { success: true, message: "Status updated." };
}

/** Mark a project done (or open it again) */
export async function setProjectDoneAction(projectId: string, done: boolean): Promise<Result> {
  plainArgs(projectId, done);
  if (typeof done !== "boolean") return { success: false, error: "Invalid input." };
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  if (!canManageProject(user.roles, user.id, project.ownerId)) return { success: false, error: "Only the project's owner and the leads can do that." };
  await prisma.project.update({ where: { id: project.id }, data: { completedAt: done ? new Date() : null } });
  refresh(project.id);
  return { success: true, message: done ? "Project marked done." : "Project reopened." };
}

/** Put tasks in a project (taking them out of any other) */
export async function addTasksToProjectAction(projectId: string, taskIds: string[]): Promise<Result> {
  plainArgs(projectId, taskIds);
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  if (isViewOnly(user.roles)) return { success: false, error: "Your account is view-only." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  if (!taskIds.length) return { success: true };
  const { count } = await prisma.task.updateMany({ where: { id: { in: taskIds }, seasonId: project.seasonId }, data: { projectId: project.id } });
  refresh(project.id);
  return { success: true, message: `${count} task${count === 1 ? "" : "s"} added.` };
}

/** Take a task out of its project (it stays on the board) */
export async function removeTaskFromProjectAction(taskId: string): Promise<Result> {
  plainArgs(taskId);
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  if (isViewOnly(user.roles)) return { success: false, error: "Your account is view-only." };
  const task = await prisma.task.findFirst({ where: { id: taskId, season: { teamId: user.teamId } }, select: { id: true, projectId: true } });
  if (!task) return { success: false, error: "Task not found." };
  await prisma.task.update({ where: { id: task.id }, data: { projectId: null } });
  refresh(task.projectId ?? undefined);
  return { success: true };
}

/**
 * Quick-add on a project's page: just a name (and maybe who), no date — it's due with the
 * project. It starts with the project's sub-team and robot.
 */
export async function quickAddProjectTaskAction(projectId: string, name: string, assigneeId: string | null): Promise<Result> {
  plainArgs(projectId, name, assigneeId);
  if (typeof name !== "string") return { success: false, error: "Name the task." };
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  if (isViewOnly(user.roles)) return { success: false, error: "Your account is view-only." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  const title = name.trim().slice(0, 300);
  if (!title) return { success: false, error: "Name the task." };
  const assignee = assigneeId
    ? await prisma.user.findFirst({ where: { id: assigneeId, teamId: user.teamId, status: "ACTIVE" }, select: { id: true } })
    : null;

  const task = await prisma.task.create({
    data: {
      seasonId:    project.seasonId,
      projectId:   project.id,
      createdById: user.id,
      name:        title,
      subTeam:     project.subTeam,
      robotId:     project.robotId,
      assignees:   assignee ? { connect: [{ id: assignee.id }] } : undefined,
    },
    select: { id: true },
  });
  if (assignee) await notify.taskAssigned(task.id, [assignee.id], user.id);
  refresh(project.id);
  return { success: true };
}

/** A task elsewhere in the season that could be added to a project */
export interface OtherTask {
  id: string;
  name: string;
  status: TaskStatus;
  subTeam: string | null;
  /** The project it's in now (adding moves it) */
  projectName: string | null;
}

/** For "Add existing tasks": the season's open tasks that aren't in this project (loaded when the picker opens) */
export async function projectTaskChoicesAction(projectId: string): Promise<{ success: true; tasks: OtherTask[] } | { success: false; error: string }> {
  plainArgs(projectId);
  const user = await me();
  if (!user) return { success: false, error: "Not signed in." };
  const project = await teamProject(projectId, user.teamId);
  if (!project) return { success: false, error: "Project not found." };
  const tasks = await prisma.task.findMany({
    where:   { seasonId: project.seasonId, status: { not: "COMPLETE" }, OR: [{ projectId: null }, { projectId: { not: project.id } }] },
    select:  { id: true, name: true, status: true, subTeam: true, project: { select: { name: true } } },
    orderBy: { name: "asc" },
    take:    1000,
  });
  return {
    success: true,
    // Tasks in no project first (adding one from another project moves it)
    tasks: tasks
      .map((t) => ({ id: t.id, name: t.name, status: t.status, subTeam: t.subTeam, projectName: t.project?.name ?? null }))
      .sort((a, b) => Number(!!a.projectName) - Number(!!b.projectName)),
  };
}
