// Projects: a body of work with its own due date, made of tasks that don't each need a date.
// Shared by server and client — no database access here (see projects-server.ts).

import type { ProjectHealth, TaskStatus } from "@/generated/prisma";
import { isViewOnly } from "@/lib/access/read-only";

export const HEALTH_OPTIONS: ProjectHealth[] = ["ON_TRACK", "AT_RISK", "OFF_TRACK"];

export const HEALTH_CONFIG: Record<ProjectHealth, { label: string; variant: "success" | "warning" | "danger"; color: string }> = {
  ON_TRACK:  { label: "On track",  variant: "success", color: "var(--color-success)" },
  AT_RISK:   { label: "At risk",   variant: "warning", color: "var(--color-warning)" },
  OFF_TRACK: { label: "Off track", variant: "danger",  color: "var(--color-danger)" },
};

/** Besides a project's owner, who can edit any project and set its status */
export const PROJECT_LEAD_ROLES = ["HEAD_MENTOR", "TEAM_LEADERSHIP", "BUILD_LEAD"] as const;

export function isProjectLead(roles: readonly string[]): boolean {
  return roles.some((r) => (PROJECT_LEAD_ROLES as readonly string[]).includes(r));
}

/** Anyone who can change things can start a project (they own it unless they pick someone else) */
export function canCreateProject(roles: readonly string[]): boolean {
  return !isViewOnly(roles);
}

/** Edit a project, set its status, mark it done or delete it: its owner and the leads */
export function canManageProject(roles: readonly string[], userId: string, ownerId: string | null): boolean {
  if (isViewOnly(roles)) return false;
  return (!!ownerId && ownerId === userId) || isProjectLead(roles);
}

type DateLike = Date | string | null | undefined;
const toDate = (d: DateLike) => (d ? new Date(d) : null);

/**
 * When a task is due: its own due date, or — when it has none and is in a project — the
 * project's due date. Use this anywhere "due" or "overdue" is worked out for a task.
 */
export function effectiveDue(task: { dueDate: DateLike; project?: { dueDate: DateLike } | null }): Date | null {
  return toDate(task.dueDate) ?? toDate(task.project?.dueDate);
}

/** A task with no date of its own that takes its project's due date */
export function dueFromProject(task: { dueDate: DateLike; project?: { dueDate: DateLike } | null }): boolean {
  return !task.dueDate && !!task.project?.dueDate;
}

const DAY = 86_400_000;
/** YYYY-MM-DD of a calendar date (stored at UTC midnight) */
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export interface ProgressTask { status: TaskStatus; estimatedHours?: number | null; startDate?: DateLike }

/** Tasks done out of the total (by hours when every task has an estimate) */
export function projectProgress(tasks: ProgressTask[]) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "COMPLETE").length;
  const hours = tasks.map((t) => t.estimatedHours ?? 0);
  const byHours = total > 0 && hours.every((h) => h > 0);
  const allHours = hours.reduce((a, b) => a + b, 0);
  const doneHours = tasks.reduce((a, t) => a + (t.status === "COMPLETE" ? t.estimatedHours ?? 0 : 0), 0);
  const fraction = total === 0 ? 0 : byHours ? doneHours / allHours : done / total;
  return { total, done, open: total - done, fraction, byHours, blocked: tasks.filter((t) => t.status === "BLOCKED").length };
}

export interface HealthSuggestion {
  health: ProjectHealth;
  /** Why, in a few words ("40% done, 70% of the time used") */
  reason: string;
  /** Its due date has passed with work still open */
  pastDue: boolean;
}

/**
 * "Today" for a team, as a time the date helpers here understand: noon UTC on the team's
 * calendar day (dates are compared as UTC days). Server pages work out the team's day key
 * with localParts(now, team timezone).dateKey and pass teamNoon(key) as `now`.
 */
export function teamNoon(dayKeyStr: string): Date {
  return new Date(`${dayKeyStr}T12:00:00.000Z`);
}

/** Past its due day and not marked done */
export function isPastDue(project: { dueDate: DateLike; completedAt?: DateLike }, now: Date = new Date()): boolean {
  const due = toDate(project.dueDate);
  return !!due && !project.completedAt && dayKey(now) > dayKey(due);
}

/**
 * What the status probably should be, from how much is done against how much of the time is
 * used. Only ever shown as a hint — a person sets the status. Pass the team's day as `now`
 * (teamNoon) so "past due" turns over at the team's midnight.
 *   On track:  no more than 10 points behind
 *   At risk:   10–25 points behind, or any task blocked
 *   Off track: more than 25 points behind, or past its due date with work open
 */
export function suggestHealth(
  project: { startDate: DateLike; dueDate: DateLike; createdAt: DateLike },
  tasks: ProgressTask[],
  now: Date = new Date(),
): HealthSuggestion {
  const p = projectProgress(tasks);
  const due = toDate(project.dueDate)!;
  const pastDue = (p.total === 0 || p.open > 0) && dayKey(now) > dayKey(due);
  if (p.total === 0) return { health: pastDue ? "OFF_TRACK" : "ON_TRACK", reason: pastDue ? "Past its due date with no tasks" : "No tasks yet", pastDue };
  if (p.open === 0) return { health: "ON_TRACK", reason: "Every task is done", pastDue: false };
  if (pastDue) return { health: "OFF_TRACK", reason: `Past its due date with ${p.open} task${p.open === 1 ? "" : "s"} open`, pastDue };

  // The start: its own, else its earliest task's, else when it was created
  const starts = tasks.map((t) => toDate(t.startDate)).filter((d): d is Date => !!d).map((d) => d.getTime());
  const start = toDate(project.startDate)?.getTime() ?? (starts.length ? Math.min(...starts) : toDate(project.createdAt)?.getTime() ?? now.getTime());
  const end = due.getTime() + DAY; // the end of the due day
  const expected = end <= start ? 1 : Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
  const behind = expected - p.fraction;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const reason = `${pct(p.fraction)} done${p.byHours ? " (by hours)" : ""}, ${pct(expected)} of the time used`;

  if (behind > 0.25) return { health: "OFF_TRACK", reason, pastDue };
  if (behind > 0.1) return { health: "AT_RISK", reason, pastDue };
  if (p.blocked > 0) return { health: "AT_RISK", reason: `${p.blocked} task${p.blocked === 1 ? "" : "s"} blocked`, pastDue };
  return { health: "ON_TRACK", reason, pastDue };
}

/** Days from today to the project's due date (negative once it has passed) */
export function daysLeft(dueDate: DateLike, now: Date = new Date()): number {
  const due = toDate(dueDate);
  if (!due) return 0;
  return Math.round((Date.parse(dayKey(due)) - Date.parse(dayKey(now))) / DAY);
}

/** What a finished task asks: how is its project going now? (see projects-server.ts) */
export interface ProjectPrompt {
  projectId: string;
  name: string;
  health: ProjectHealth;
  healthNote: string | null;
  done: number;
  total: number;
  suggested: HealthSuggestion;
  /** Every task in it is done — offer to mark the project done */
  allDone: boolean;
}

/** Link to a project's page */
export const projectHref = (id: string) => `/tasks/projects/${id}`;
