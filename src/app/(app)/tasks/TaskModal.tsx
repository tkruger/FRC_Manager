"use client";

import { ShareButton } from "@/components/ShareButton";
import { subTeamNote } from "@/lib/kanban-style";
import { useState, useTransition, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogClose, DialogFooter } from "@/components/ui/dialog";
import { ChangeHistory } from "@/components/history/ChangeHistory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/markdown/Markdown";
import { MarkdownEditor } from "@/components/markdown/MarkdownEditor";
import { TaskScheduleFields } from "./TaskScheduleFields";
import { Select } from "@/components/ui/select";
import { updateTaskAction, updateTaskStatusAction, deleteTaskAction } from "@/app/actions/tasks";
import { STATUS_CONFIG, PRIORITY_CONFIG, SUBTEAM_COLORS, SUBTEAM_OPTIONS, PRIORITY_OPTIONS, STATUS_OPTIONS, shortDate, isOverdue } from "@/lib/schedule-helpers";
import { useTodayKey } from "@/components/TodayProvider";
import { formatDate } from "@/lib/utils";
import type { TaskStatus, TaskPriority, SubTeam, ProjectHealth } from "@/generated/prisma";
import { toast } from "@/components/ui/toast";
import { useViewOnly } from "@/components/access/ViewOnly";
import { HealthDot } from "@/components/projects/Health";
import { showProjectPrompt } from "@/components/projects/ProjectPrompt";
import { dueFromProject, projectHref } from "@/lib/projects";

/** The project a task is in, as the task screens show it */
export interface TaskProject {
  id: string;
  name: string;
  /** ISO — the task is due then when it has no due date of its own */
  dueDate: string;
  health: ProjectHealth;
}

/** A project a task can be put in (the Project pickers) */
export interface ProjectOption {
  id: string;
  name: string;
  dueDate: string;
  /** Defaults for new tasks in it */
  subTeam: string | null;
  robotId: string | null;
}

export interface TaskModalData {
  id: string;
  name: string;
  /** Longer Markdown notes — only shown here, never on cards or lists */
  details: string | null;
  status: string;
  priority: string;
  subTeam: string | null;
  startDate: string | null;
  dueDate: string | null;
  /** Dates follow the prerequisites (lagDays after the last is due, durationDays long) */
  autoSchedule?: boolean;
  durationDays?: number | null;
  lagDays?: number;
  estimatedHours: number | null;
  actualHours: number | null;
  isMilestone: boolean;
  designReviewRequired: boolean;
  designReviewStatus: string;
  blockersNotes: string | null;
  completionDate: string | null;
  assignees: { id: string; name: string }[];
  prerequisites: { id: string; name: string; status: string }[];
  dependents: { id: string; name: string; status: string; autoSchedule?: boolean }[];
  robot: { id: string; displayName: string } | null;
  project?: TaskProject | null;
  kickoffDate?: string;
  endDate?: string;
}

/** Removes ?task= from the address (after closing a card opened from a link), so a refresh doesn't reopen it */
export function clearOpenTaskParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("task")) return;
  url.searchParams.delete("task");
  window.history.replaceState(window.history.state, "", url.pathname + url.search);
}

interface Props {
  task: TaskModalData | null;
  allTasks?: { id: string; name: string; status: string; dueDate?: string | null }[];
  allMembers?: { id: string; name: string }[];
  allRobots?: { id: string; displayName: string }[];
  /** Open projects, for the Project picker */
  projects?: ProjectOption[];
  kickoffDate?: string;
  endDate?: string;
  onClose: () => void;
  onUpdated?: () => void;
}

export function TaskModal({ task, allTasks = [], allMembers = [], allRobots = [], projects = [], kickoffDate, endDate, onClose, onUpdated }: Props) {
  const viewOnly = useViewOnly();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [localStatus, setLocalStatus] = useState(task?.status ?? "NOT_STARTED");
  const todayKey = useTodayKey();

  if (!task) return null;

  const statusCfg   = STATUS_CONFIG[task.status as TaskStatus];
  const priorityCfg = PRIORITY_CONFIG[task.priority as TaskPriority];
  const stColor     = SUBTEAM_COLORS[task.subTeam ?? ""] ?? "#64748B";
  const overdue     = isOverdue({ dueDate: task.dueDate, status: task.status, project: task.project }, todayKey);
  // No due date of its own: due with its project
  const projectDue  = dueFromProject(task) ? task.project : null;

  function handleStatusChange(newStatus: string) {
    if (!task) return;
    setLocalStatus(newStatus);
    startTransition(async () => {
      const res = await updateTaskStatusAction(task.id, newStatus as TaskStatus);
      if (res.success) toast.success("Status updated"); else toast.error("Couldn't update the status.");
      showProjectPrompt(res.projectPrompt);
      onUpdated?.();
      router.refresh();
    });
  }

  function handleDelete() {
    if (!task) return;
    if (!confirm("Delete this task? This cannot be undone.")) return;
    startTransition(async () => {
      await deleteTaskAction(task.id);
      onClose();
      router.refresh();
    });
  }

  const robotOptions = allRobots.map((r) => ({ value: r.id, label: r.displayName }));
  const toDateVal = (d: string | null) => d ? new Date(d).toISOString().split("T")[0] : "";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={task.name} className="sm:max-w-2xl">
        {/* The dialog body scrolls; the action buttons stick to its bottom */}
        <div className="space-y-4">

          {!editing ? (
            <>
              {/* Badges row */}
              <div className="flex flex-wrap gap-2">
                <Badge variant={statusCfg?.variant ?? "neutral"}>{statusCfg?.label ?? task.status}</Badge>
                <Badge variant={priorityCfg?.variant ?? "neutral"}>{priorityCfg?.label ?? task.priority}</Badge>
                {task.subTeam && <span className="badge text-[#1f2430]" style={{ backgroundColor: subTeamNote(stColor) }}>{task.subTeam.replace(/_/g, " ")}</span>}
                {task.isMilestone && <Badge variant="info">◆ Milestone</Badge>}
                {overdue && <Badge variant="danger">Overdue</Badge>}
                <ShareButton path={`/tasks/${task.id}`} title={`Task: ${task.name}`} className="ml-auto" />
              </div>

              {/* Its project */}
              {task.project && (
                <Link
                  href={projectHref(task.project.id)}
                  className="flex items-center gap-2 rounded-lg border border-(--color-border) px-3 py-2 text-sm transition-colors hover:bg-(--color-surface-overlay)"
                >
                  <HealthDot health={task.project.health} />
                  <span className="min-w-0 truncate">
                    <span className="text-(--color-text-secondary)">Project </span>
                    <span className="font-medium text-(--color-text-primary)">{task.project.name}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-small text-(--color-text-secondary)">Due {shortDate(task.project.dueDate)}</span>
                </Link>
              )}

              {/* Status quick-change */}
              <div className="flex items-center gap-3 p-3 rounded-lg bg-(--color-surface-overlay)">
                <span className="text-small text-(--color-text-secondary)">Status</span>
                <select
                  value={localStatus}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  disabled={isPending || viewOnly}
                  className="text-sm font-medium bg-transparent border-none focus:outline-none cursor-pointer text-(--color-text-primary)"
                >
                  {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>

              {/* Dates + hours */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: "Start",      value: shortDate(task.startDate ? new Date(task.startDate) : null) },
                  projectDue
                    ? { label: "Due", value: `By ${shortDate(projectDue.dueDate)}`, muted: true, title: `No date of its own: due with ${projectDue.name}` }
                    : { label: "Due", value: shortDate(task.dueDate ? new Date(task.dueDate) : null) },
                  { label: "Est. hours", value: task.estimatedHours != null ? `${task.estimatedHours}h` : "—" },
                  { label: "Actual",     value: task.actualHours    != null ? `${task.actualHours}h`    : "—" },
                ].map((m: { label: string; value: string; muted?: boolean; title?: string }) => (
                  <div key={m.label} className="rounded-md bg-(--color-surface-overlay) px-3 py-2" title={m.title}>
                    <p className="text-label text-(--color-text-secondary)">{m.label}</p>
                    <p className={`text-sm font-medium mt-0.5 ${m.muted ? "text-(--color-text-secondary)" : "text-(--color-text-primary)"}`}>{m.value}</p>
                  </div>
                ))}
              </div>
              {task.autoSchedule && (
                <p className="text-small text-(--color-text-secondary)">
                  ⏱ Scheduled after its prerequisites — {task.isMilestone ? "due" : `takes ${task.durationDays ?? 1} day${task.durationDays === 1 ? "" : "s"}, starting`}{" "}
                  {task.lagDays ? `${Math.abs(task.lagDays)} day${Math.abs(task.lagDays) === 1 ? "" : "s"} ${task.lagDays > 0 ? "after" : "before"}` : "when"} the last one is due. Its dates move with them.
                </p>
              )}

              {/* Details (Markdown) */}
              {task.details && (
                <div>
                  <p className="text-label text-(--color-text-secondary) mb-1">Details</p>
                  <div className="rounded-md border border-(--color-border) px-3 py-2.5">
                    <Markdown>{task.details}</Markdown>
                  </div>
                </div>
              )}

              {/* Blockers */}
              {task.blockersNotes && (
                <div className="rounded-md bg-(--color-danger)/8 border border-(--color-danger)/20 px-3 py-2">
                  <p className="text-label text-(--color-danger) mb-0.5">Blockers</p>
                  <p className="text-sm text-(--color-text-primary)">{task.blockersNotes}</p>
                </div>
              )}

              {/* Assignees */}
              {task.assignees.length > 0 && (
                <div>
                  <p className="text-label text-(--color-text-secondary) mb-2">Assignees</p>
                  <div className="flex flex-wrap gap-2">
                    {task.assignees.map((a) => (
                      <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-(--color-surface-overlay) text-sm text-(--color-text-primary)">
                        <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white"
                          style={{ backgroundColor: "var(--color-primary)" }}>
                          {a.name[0].toUpperCase()}
                        </span>
                        {a.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Dependencies */}
              {(task.prerequisites.length > 0 || task.dependents.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {task.prerequisites.length > 0 && (
                    <div>
                      <p className="text-label text-(--color-text-secondary) mb-2">Prerequisites</p>
                      <div className="space-y-1">
                        {task.prerequisites.map((p) => {
                          const cfg = STATUS_CONFIG[p.status as TaskStatus];
                          return (
                            <div key={p.id} className="flex items-center justify-between text-sm">
                              <span className="text-(--color-text-primary) truncate">{p.name}</span>
                              <Badge variant={cfg?.variant ?? "neutral"} className="ml-2 shrink-0">{cfg?.label ?? p.status}</Badge>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {task.dependents.length > 0 && (
                    <div>
                      <p className="text-label text-(--color-text-secondary) mb-2">Unlocks</p>
                      <div className="space-y-1">
                        {task.dependents.map((d) => {
                          const cfg = STATUS_CONFIG[d.status as TaskStatus];
                          return (
                            <div key={d.id} className="flex items-center justify-between text-sm">
                              <span className="text-(--color-text-primary) truncate">{d.name}</span>
                              <Badge variant={cfg?.variant ?? "neutral"} className="ml-2 shrink-0">{cfg?.label ?? d.status}</Badge>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Design review */}
              {task.designReviewRequired && (
                <div className="rounded-md bg-(--color-surface-overlay) px-3 py-2">
                  <p className="text-label text-(--color-text-secondary)">Design review</p>
                  <p className="text-sm font-medium text-(--color-text-primary) mt-0.5">
                    {task.designReviewStatus.replace(/_/g, " ")}
                  </p>
                </div>
              )}

              <ChangeHistory entityType="task" entityId={task.id} />

              {/* Actions — pinned to the bottom of the card while the rest scrolls behind */}
              <DialogFooter>
                {!viewOnly && <Button size="sm" onClick={() => setEditing(true)}>Edit task</Button>}
                {!viewOnly && <Button variant="danger" size="sm" onClick={handleDelete} isLoading={isPending}>Delete</Button>}
                <DialogClose asChild>
                  <Button variant="outline" size="sm">Close</Button>
                </DialogClose>
              </DialogFooter>
            </>
          ) : (
            <EditTaskForm
              task={task}
              allTasks={allTasks}
              allMembers={allMembers}
              allRobots={allRobots}
              projects={projects}
              kickoffDate={kickoffDate}
              endDate={endDate}
              onCancel={() => setEditing(false)}
              onSaved={() => { setEditing(false); onUpdated?.(); router.refresh(); }}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Inline edit form inside the modal ────────────────────────────────────────

function EditTaskForm({ task, allTasks, allMembers, allRobots, projects, kickoffDate, endDate, onCancel, onSaved }: {
  task: TaskModalData;
  allTasks: { id: string; name: string; status: string; dueDate?: string | null }[];
  allMembers: { id: string; name: string }[];
  allRobots: { id: string; displayName: string }[];
  projects: ProjectOption[];
  kickoffDate?: string;
  endDate?: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [selectedAssignees, setSelectedAssignees] = useState(task.assignees.map((a) => a.id));
  const [selectedPrereqs,   setSelectedPrereqs]   = useState(task.prerequisites.map((p) => p.id));
  const [assigneeSearch,    setAssigneeSearch]     = useState("");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const boundAction = updateTaskAction.bind(null, task.id);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await boundAction(null, fd);
      if (result.success) {
        toast.success(result.moved ? `Task saved — moved ${result.moved} task${result.moved === 1 ? "" : "s"} after it` : "Task saved");
        showProjectPrompt(result.projectPrompt);
        onSaved();
      }
      else setError(result.error ?? "Save failed.");
    });
  }

  const toDateVal = (d: string | null) => d ? new Date(d).toISOString().split("T")[0] : "";

  // Moving the due date of a task others depend on: offer to move them by as many days
  const [due, setDue] = useState(toDateVal(task.dueDate));
  // Tasks after it with their own dates (offered a move) / scheduled after it (always follow)
  const openAfter = task.dependents.filter((dep) => dep.status !== "COMPLETE" && !dep.autoSchedule);
  const autoAfter = task.dependents.filter((dep) => dep.status !== "COMPLETE" && dep.autoSchedule);
  const dueShift = task.dueDate && due
    ? Math.round((new Date(due).getTime() - new Date(toDateVal(task.dueDate)).getTime()) / 86_400_000)
    : 0;
  const robotOptions = allRobots.map((r) => ({ value: r.id, label: r.displayName }));

  // Its project: the open ones, plus its own (it may be marked done)
  const [projectId, setProjectId] = useState(task.project?.id ?? "");
  const projectChoices: { id: string; name: string; dueDate: string }[] =
    task.project && !projects.some((p) => p.id === task.project!.id) ? [...projects, task.project] : projects;
  const project = projectChoices.find((p) => p.id === projectId) ?? null;

  // Assignee search helpers
  const assigneeMap = Object.fromEntries(allMembers.map((m) => [m.id, m]));
  const searchResults = assigneeSearch.trim()
    ? allMembers.filter(
        (m) =>
          !selectedAssignees.includes(m.id) &&
          m.name.toLowerCase().includes(assigneeSearch.toLowerCase())
      )
    : [];

  function addAssignee(id: string) {
    setSelectedAssignees((p) => [...p, id]);
    setAssigneeSearch("");
    searchRef.current?.focus();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div className="text-sm text-(--color-danger) bg-(--color-danger)/10 rounded px-3 py-2">{error}</div>}
      <Field label="Task name" name="name" required defaultValue={task.name} />
      <MarkdownEditor name="details" label="Details" defaultValue={task.details ?? ""} rows={6} />

      <div className="grid grid-cols-2 gap-4 [&>*]:min-w-0">
        <Select label="Status" name="status" options={STATUS_OPTIONS} defaultValue={task.status} />
        <Select label="Priority" name="priority" options={PRIORITY_OPTIONS} defaultValue={task.priority} />
      </div>
      <div className="grid grid-cols-2 gap-4 [&>*]:min-w-0">
        <Select label="Sub-team" name="subTeam" placeholder="Any" options={SUBTEAM_OPTIONS} defaultValue={task.subTeam ?? ""} />
        {allRobots.length > 0 && (
          <Select label="Robot" name="robotId" placeholder="Any / team-wide" options={robotOptions} defaultValue={task.robot?.id ?? ""} />
        )}
      </div>
      {/* Always sent ("" = none), so saving applies it */}
      {projectChoices.length > 0 ? (
        <Select label="Project" name="projectId" placeholder="None"
          options={projectChoices.map((p) => ({ value: p.id, label: `${p.name} (due ${shortDate(p.dueDate)})` }))}
          value={projectId} onChange={(e) => setProjectId(e.target.value)} />
      ) : (
        <input type="hidden" name="projectId" value="" />
      )}
      <TaskScheduleFields kickoffDate={kickoffDate} endDate={endDate} due={due} onDueChange={setDue} project={project}
        initial={{ autoSchedule: task.autoSchedule, startDate: task.startDate, dueDate: task.dueDate, durationDays: task.durationDays, lagDays: task.lagDays }}
        prereqDues={selectedPrereqs.map((id) => allTasks.find((t) => t.id === id)?.dueDate ?? null)} />
      {/* Due date moved: move the tasks that come after it too */}
      {dueShift !== 0 && autoAfter.length > 0 && (
        <p className="rounded-md bg-(--color-surface-overlay) px-3 py-2.5 text-small text-(--color-text-secondary)">
          {autoAfter.length} task{autoAfter.length === 1 ? " is" : "s are"} scheduled after this one and will move with it ({autoAfter.slice(0, 3).map((dep) => dep.name).join(", ")}{autoAfter.length > 3 ? ", …" : ""}).
        </p>
      )}
      {dueShift !== 0 && openAfter.length > 0 && (
        <label className="flex items-start gap-2 rounded-md bg-(--color-surface-overlay) px-3 py-2.5 text-sm cursor-pointer">
          <input type="checkbox" name="shiftDependents" defaultChecked className="mt-0.5 rounded" />
          <span className="text-(--color-text-primary)">
            Also move what comes after it {Math.abs(dueShift)} day{Math.abs(dueShift) === 1 ? "" : "s"} {dueShift > 0 ? "later" : "earlier"}
            <span className="block text-small text-(--color-text-secondary)">
              {openAfter.slice(0, 3).map((dep) => dep.name).join(", ")}{openAfter.length > 3 ? ` and ${openAfter.length - 3} more` : ""}, and anything that depends on them. Finished tasks stay put.
            </span>
          </span>
        </label>
      )}
      <Field label="Estimated hours" name="estimatedHours" type="number" min="0" step="0.5" defaultValue={task.estimatedHours ?? ""} />
      <div className="space-y-2">
        <label className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" name="isMilestone" defaultChecked={task.isMilestone} className="rounded" />
          <span className="text-sm text-(--color-text-primary)">Milestone</span>
        </label>
        <label className="flex items-center gap-3 min-h-11 cursor-pointer">
          <input type="checkbox" name="designReviewRequired" defaultChecked={task.designReviewRequired} className="rounded" />
          <span className="text-sm text-(--color-text-primary)">Design review required</span>
        </label>
      </div>

      {/* Assignees — searchable picker */}
      {allMembers.length > 0 && (
        <div>
          <p className="text-sm font-medium text-(--color-text-primary) mb-2">Assignees</p>

          {/* Hidden inputs carry selected IDs to the form */}
          {selectedAssignees.map((id) => (
            <input key={id} type="hidden" name="assigneeIds" value={id} />
          ))}

          {/* Selected chips */}
          {selectedAssignees.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {selectedAssignees.map((id) => {
                const m = assigneeMap[id];
                if (!m) return null;
                return (
                  <span key={id}
                    className="inline-flex items-center gap-1 pl-1 pr-2 py-0.5 rounded-full bg-(--color-primary)/10 border border-(--color-primary)/25 text-sm">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: "var(--color-primary)" }}>
                      {m.name[0].toUpperCase()}
                    </span>
                    <span className="text-(--color-text-primary)">{m.name}</span>
                    <button type="button" onClick={() => setSelectedAssignees((p) => p.filter((i) => i !== id))}
                      className="ml-0.5 text-(--color-text-secondary) hover:text-(--color-danger) transition-colors leading-none">
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* Search input + inline results (no portal — avoids Radix dialog click-outside interception) */}
          <input
            ref={searchRef}
            type="text"
            value={assigneeSearch}
            onChange={(e) => setAssigneeSearch(e.target.value)}
            placeholder="Search team members…"
            className="w-full rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-(--color-primary)/40 focus:border-(--color-primary)"
          />
          {assigneeSearch.trim() && (
            <div
              className="mt-1 rounded-md border border-(--color-border) overflow-hidden"
              style={{ backgroundColor: "var(--color-surface)" }}
            >
              {searchResults.length === 0 ? (
                <p className="px-3 py-2 text-sm text-(--color-text-secondary)">No members found</p>
              ) : (
                searchResults.map((m) => (
                  <button key={m.id} type="button" onClick={() => addAssignee(m.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-(--color-surface-overlay) transition-colors text-left border-b border-(--color-table-border) last:border-0">
                    <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: "var(--color-primary)" }}>
                      {m.name[0].toUpperCase()}
                    </span>
                    <span className="text-(--color-text-primary)">{m.name}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Prerequisites */}
      {allTasks.length > 0 && (
        <div>
          <p className="text-sm font-medium text-(--color-text-primary) mb-2">Prerequisites</p>
          <div className="max-h-36 overflow-y-auto space-y-0.5 rounded-md border border-(--color-border) p-2">
            {allTasks.filter((t) => t.id !== task.id).map((t) => (
              <label key={t.id} className={`flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer text-sm ${selectedPrereqs.includes(t.id) ? "bg-(--color-primary)/10" : "hover:bg-(--color-surface-overlay)"}`}>
                <input type="checkbox" name="prerequisiteIds" value={t.id} checked={selectedPrereqs.includes(t.id)}
                  onChange={(e) => setSelectedPrereqs(p => e.target.checked ? [...p, t.id] : p.filter(id => id !== t.id))} className="rounded" />
                <span className="text-(--color-text-primary) truncate">{t.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <Textarea label="Blockers / notes" name="blockersNotes" rows={2} defaultValue={task.blockersNotes ?? ""} />

      {/* Pinned to the bottom of the card while the form scrolls behind */}
      <DialogFooter>
        <Button type="submit" isLoading={isPending}>Save changes</Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </DialogFooter>
    </form>
  );
}


