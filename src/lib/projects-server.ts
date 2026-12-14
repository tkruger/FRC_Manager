// Projects on the server: database filters for "when is a task due" and what happens when a
// task in a project is finished. Server-only.

import type { Prisma, TaskStatus } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { notifyUsers } from "@/lib/notify/deliver";
import { VIEW_ONLY_ROLES } from "@/lib/access/read-only";
import { claimOnce } from "@/lib/notify/claim";
import { FALLBACK_TIMEZONE, localParts } from "@/lib/notify/time";
import { canManageProject, HEALTH_CONFIG, projectHref, projectProgress, suggestHealth, teamNoon, type ProjectPrompt } from "./projects";

/**
 * Today for a team: its calendar day (YYYY-MM-DD), that day's UTC midnight (for "due before
 * today" filters, as due dates are stored at UTC midnight) and noon (for lib/projects helpers).
 */
export function teamDay(timezone: string | null | undefined, now: Date = new Date()) {
  const key = localParts(now, timezone || FALLBACK_TIMEZONE).dateKey;
  return { key, start: new Date(`${key}T00:00:00.000Z`), noon: teamNoon(key) };
}

// ── When a task is due, in database queries ─────────────────────────────────
// A task is due on its own due date, or — with none — on its project's. These return one
// condition each; put them in an AND list so they don't replace another OR in the same where:
//   where: { seasonId, AND: [dueBefore(now)] }

/** Due before `at` (overdue, when `at` is now) */
export function dueBefore(at: Date): Prisma.TaskWhereInput {
  return { OR: [{ dueDate: { lt: at } }, { dueDate: null, project: { dueDate: { lt: at } } }] };
}

/** Due on or after `from` and before `to` */
export function dueBetween(from: Date, to: Date): Prisma.TaskWhereInput {
  return { OR: [{ dueDate: { gte: from, lt: to } }, { dueDate: null, project: { dueDate: { gte: from, lt: to } } }] };
}

/** Has a due date at all (its own, or its project's) */
export const HAS_DUE: Prisma.TaskWhereInput = { OR: [{ dueDate: { not: null } }, { project: { isNot: null } }] };

/** Someone who can own a project: an active member who isn't view-only (they couldn't update it) */
export function ownerWhere(teamId: string): Prisma.UserWhereInput {
  // (someone with no roles at all isn't view-only either)
  return { teamId, status: "ACTIVE", OR: [{ roles: { some: { role: { notIn: [...VIEW_ONLY_ROLES] } } } }, { roles: { none: {} } }] };
}

/** Include on a task query so effectiveDue() can be used on the results */
export const PROJECT_DUE_SELECT = { select: { id: true, name: true, dueDate: true } } as const;

// ── A task in a project was finished ────────────────────────────────────────

/** Ask about a project at most this often (unless all its work just got done) */
const ASK_EVERY_MS = 20 * 3_600_000;

export interface CompletionFollowUp {
  /** Show the person who finished it the "How's it going?" dialog */
  prompt: ProjectPrompt | null;
  /** One line about the project, for replies (Discord): "Intake: 5 of 8 done · suggested At risk" */
  summary: string | null;
}

/**
 * After a task's status changes. When it just became Complete and is in an open project:
 * - someone who can set the project's status (its owner or a lead) gets the prompt — in the
 *   app; on Discord the reply shows the progress instead;
 * - otherwise the owner is told it was finished and asked to update the status.
 * Each project is asked about at most once every 20 hours, except when its last task is done.
 * Best effort: never throws.
 */
export async function afterTaskStatusChange(
  taskId: string,
  prevStatus: TaskStatus | null | undefined,
  newStatus: TaskStatus | null | undefined,
  actor: { id: string; roles: readonly string[] },
  source: "app" | "discord" = "app",
): Promise<CompletionFollowUp> {
  const none = { prompt: null, summary: null };
  if (newStatus !== "COMPLETE" || prevStatus === "COMPLETE") return none;
  try {
    const task = await prisma.task.findUnique({
      where:  { id: taskId },
      select: {
        name: true,
        project: {
          select: {
            id: true, name: true, ownerId: true, health: true, healthNote: true, healthAskedAt: true, completedAt: true,
            startDate: true, dueDate: true, createdAt: true,
            tasks: { select: { status: true, estimatedHours: true, startDate: true } },
            season: { select: { team: { select: { timezone: true } } } },
          },
        },
      },
    });
    const project = task?.project;
    if (!task || !project || project.completedAt) return none;

    const p = projectProgress(project.tasks);
    const suggested = suggestHealth(project, project.tasks, teamDay(project.season.team.timezone).noon);
    const allDone = p.total > 0 && p.open === 0;
    const summary = `${project.name}: ${p.done} of ${p.total} done${allDone ? " — every task is done" : ` · suggested ${HEALTH_CONFIG[suggested.health].label}`}`;

    // Who gets asked: the person who finished it, if they can set the status (in the app);
    // otherwise the owner, unless they finished it themselves. Nobody: nothing is spent.
    const askHere = canManageProject(actor.roles, actor.id, project.ownerId) && source === "app";
    const tellOwner = !askHere && !!project.ownerId && project.ownerId !== actor.id;
    if (!askHere && !tellOwner) return { prompt: null, summary };

    if (allDone) {
      // The owner hears "every task is done" once each time it gets there (ticking the last
      // task off and on again doesn't repeat it); the person finishing it is always asked
      if (tellOwner && !(await claimOnce(`project-alldone:${project.id}:${p.total}`))) return { prompt: null, summary };
    } else {
      const now = new Date();
      if (project.healthAskedAt && now.getTime() - project.healthAskedAt.getTime() < ASK_EVERY_MS) return { prompt: null, summary };
      // Claim the ask, so two finishes at the same time don't both ask
      const claimed = await prisma.project.updateMany({
        where: { id: project.id, healthAskedAt: project.healthAskedAt },
        data:  { healthAskedAt: now },
      });
      if (claimed.count === 0) return { prompt: null, summary };
    }

    if (askHere) {
      return {
        prompt: { projectId: project.id, name: project.name, health: project.health, healthNote: project.healthNote, done: p.done, total: p.total, suggested, allDone },
        summary,
      };
    }

    // Tell the owner
    if (tellOwner && project.ownerId) {
      const who = await prisma.user.findUnique({ where: { id: actor.id }, select: { name: true } });
      await notifyUsers([project.ownerId], {
        topic: "projects.status",
        type:  allDone ? "PROJECT_DUE_SOON" : "PROJECT_STATUS",
        title: allDone ? `✅ Every task in ${project.name} is done` : `${who?.name ?? "Someone"} finished ${task.name}`,
        body:  allDone
          ? `${who?.name ?? "Someone"} finished the last one, ${task.name}. Mark the project done?`
          : `${project.name}: ${p.done} of ${p.total} done. Is it still ${HEALTH_CONFIG[project.health].label.toLowerCase()}? Suggested: ${HEALTH_CONFIG[suggested.health].label}.`,
        url:   `${projectHref(project.id)}?status=1`,
        tag:   `project-status-${project.id}`,
      });
    }
    return { prompt: null, summary };
  } catch (e) {
    console.error("[projects] completion follow-up failed", e);
    return none;
  }
}
