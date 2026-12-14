"use client";

// A project's tasks: tick them off, take them out, add new ones by name, or pull in existing ones.

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { TaskStatus } from "@/generated/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { showProjectPrompt } from "@/components/projects/ProjectPrompt";
import { updateTaskStatusAction } from "@/app/actions/tasks";
import { addTasksToProjectAction, projectTaskChoicesAction, quickAddProjectTaskAction, removeTaskFromProjectAction, type OtherTask } from "@/app/actions/projects";
import { daysLeft, effectiveDue } from "@/lib/projects";
import { shortDate, STATUS_CONFIG } from "@/lib/schedule-helpers";
import { cn } from "@/lib/utils";
import { SubTeamChip } from "../parts";

export interface ProjectTask {
  id: string;
  name: string;
  status: TaskStatus;
  /** Its own due date (ISO), if it has one */
  dueDate: string | null;
  subTeam: string | null;
  isMilestone: boolean;
  assignees: { id: string; name: string }[];
}

const dayKey = (iso: string) => iso.slice(0, 10);

export function ProjectTasks({ projectId, projectDue, now, tasks, members, canEdit, defaults }: {
  projectId: string;
  /** The project's due date (ISO) */
  projectDue: string;
  /** The team's today (teamNoon, ISO), so "overdue" turns over at the team's midnight */
  now: string;
  tasks: ProjectTask[];
  members: { id: string; name: string }[];
  canEdit: boolean;
  /** What new tasks start with ("in Mechanical for Comp bot") */
  defaults: string | null;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [picking, setPicking] = useState(false);
  // Changes shown before the page catches up (cleared when new tasks arrive)
  const [statusOf, setStatusOf] = useState<Record<string, TaskStatus>>({});
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(tasks);
  if (shown !== tasks) { setShown(tasks); setStatusOf({}); setRemoved(new Set()); }

  const list = tasks.filter((t) => !removed.has(t.id)).map((t) => ({ ...t, status: statusOf[t.id] ?? t.status }));
  const doneCount = list.filter((t) => t.status === "COMPLETE").length;
  const at = new Date(now);

  function toggle(t: ProjectTask) {
    const next: TaskStatus = t.status === "COMPLETE" ? "IN_PROGRESS" : "COMPLETE";
    setStatusOf((s) => ({ ...s, [t.id]: next }));
    start(async () => {
      const res = await updateTaskStatusAction(t.id, next);
      if (!res.success) {
        setStatusOf((s) => { const n = { ...s }; delete n[t.id]; return n; });
        toast.error("Couldn't update the task.");
        return;
      }
      showProjectPrompt(res.projectPrompt);
      router.refresh();
    });
  }

  function remove(t: ProjectTask) {
    setRemoved((r) => new Set(r).add(t.id));
    start(async () => {
      const res = await removeTaskFromProjectAction(t.id);
      if (!res.success) {
        setRemoved((r) => { const n = new Set(r); n.delete(t.id); return n; });
        toast.error(res.error);
        return;
      }
      toast.success(t.dueDate ? `${t.name} is out of the project` : `${t.name} is out of the project — it has no due date now`);
      router.refresh();
    });
  }

  return (
    <section className="card space-y-4" aria-labelledby="project-tasks">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="project-tasks" className="text-h2 text-(--color-text-primary)">
          Tasks {list.length > 0 && <span className="text-base font-normal text-(--color-text-secondary)">{doneCount} of {list.length} done</span>}
        </h2>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPicking(true)}>Add existing tasks</Button>
            <Link href={`/tasks/new?project=${encodeURIComponent(projectId)}`}>
              <Button type="button" size="sm" variant="outline">+ New task with details</Button>
            </Link>
          </div>
        )}
      </div>

      {list.length === 0 ? (
        <p className="text-small text-(--color-text-secondary)">
          No tasks yet. Add the steps that make up this project — they&apos;re due {shortDate(projectDue)} unless you give them a date of their own.
        </p>
      ) : (
        <ul className="-mx-5 divide-y divide-(--color-border) border-y border-(--color-border)">
          {list.map((t) => {
            const isDone = t.status === "COMPLETE";
            const due = effectiveDue({ dueDate: t.dueDate, project: { dueDate: projectDue } });
            const overdue = !isDone && !!due && daysLeft(due, at) < 0;
            const late = !!t.dueDate && dayKey(t.dueDate) > dayKey(projectDue);
            const cfg = STATUS_CONFIG[t.status];
            return (
              <li key={t.id} className="flex items-start gap-3 px-5 py-3">
                {/* A 44px tap target around the box, so a near miss doesn't open the task */}
                <label className={cn("-my-2.5 -ml-3 flex h-11 w-11 shrink-0 items-center justify-center", canEdit ? "cursor-pointer" : "cursor-default")}>
                  <input
                    type="checkbox"
                    checked={isDone}
                    disabled={!canEdit}
                    onChange={() => toggle(t)}
                    aria-label={isDone ? `Mark ${t.name} not done` : `Mark ${t.name} done`}
                    className="h-5 w-5 cursor-pointer accent-(--color-success) disabled:cursor-default"
                  />
                </label>
                <div className="min-w-0 flex-1 space-y-1">
                  <Link
                    href={`/tasks?task=${encodeURIComponent(t.id)}`}
                    className={cn("block font-medium break-words hover:text-(--color-primary)", isDone ? "text-(--color-text-secondary) line-through" : "text-(--color-text-primary)")}
                  >
                    {t.isMilestone && <span className="mr-1 text-(--color-primary)">◆</span>}
                    {t.name}
                  </Link>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-(--color-text-secondary)">
                    <Badge variant={cfg.variant}>{cfg.label}</Badge>
                    {t.subTeam && <SubTeamChip value={t.subTeam} />}
                    <span>{t.assignees.length ? names(t.assignees) : "Unassigned"}</span>
                    <span className={cn(overdue && "font-medium text-(--color-danger)")}>
                      {t.dueDate ? `Due ${shortDate(t.dueDate)}` : <span className={overdue ? undefined : "text-(--color-text-disabled)"} title="Due with the project">by {shortDate(projectDue)}</span>}
                      {overdue && " · overdue"}
                    </span>
                    {late && !isDone && (
                      <span className="text-(--color-warning)" title="This task is due after the project is">⚠ after the project&apos;s due date</span>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => remove(t)}
                    title="Take out of the project"
                    aria-label={`Take ${t.name} out of the project`}
                    className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-surface-overlay) hover:text-(--color-danger)"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <div className="space-y-1.5">
          <QuickAdd projectId={projectId} members={members} />
          <p className="text-small text-(--color-text-secondary)">
            New tasks are due with the project ({shortDate(projectDue)}){defaults && <> and start {defaults}</>}.
          </p>
        </div>
      )}
      {canEdit && picking && <AddExistingDialog projectId={projectId} onClose={() => setPicking(false)} />}
    </section>
  );
}

/** "Alex, Sam +2" */
function names(people: { name: string }[]) {
  const first = people.slice(0, 2).map((p) => p.name).join(", ");
  return people.length > 2 ? `${first} +${people.length - 2}` : first;
}

const fieldClass =
  "h-10 rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) placeholder:text-(--color-text-disabled) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20";

/** A name and maybe who — it's due with the project */
function QuickAdd({ projectId, members }: { projectId: string; members: { id: string; name: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [who, setWho] = useState("");
  const [saving, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    start(async () => {
      const res = await quickAddProjectTaskAction(projectId, name, who || null);
      if (!res.success) { toast.error(res.error); return; }
      setName("");
      router.refresh();
      input.current?.focus();
    });
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
      <input
        ref={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={300}
        placeholder="Add a task…" aria-label="New task's name"
        className={cn(fieldClass, "w-full min-w-0 sm:flex-1")}
      />
      <div className="flex gap-2">
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Assign to" className={cn(fieldClass, "min-w-0 flex-1 px-2.5 sm:w-44 sm:flex-none")}>
          <option value="">Unassigned</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <Button type="submit" size="sm" className="h-10" isLoading={saving} disabled={!name.trim()}>Add</Button>
      </div>
    </form>
  );
}

/** Pick tasks from the season to put in the project */
function AddExistingDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const router = useRouter();
  // Loaded when the dialog opens, not with every view of the page
  const [others, setOthers] = useState<OtherTask[] | null>(null);
  useEffect(() => {
    let live = true;
    projectTaskChoicesAction(projectId).then((r) => { if (live) setOthers(r.success ? r.tasks : []); });
    return () => { live = false; };
  }, [projectId]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, start] = useTransition();

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (others ?? []).filter((t) => words.every((w) => t.name.toLowerCase().includes(w)));

  function flip(id: string) {
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function add() {
    start(async () => {
      const res = await addTasksToProjectAction(projectId, [...picked]);
      if (!res.success) { toast.error(res.error); return; }
      toast.success(res.message ?? "Tasks added.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent title="Add existing tasks" description="Tasks already in another project move to this one." className="sm:max-w-xl">
        <div className="sticky -top-5 z-10 -mx-5 -mt-5 bg-(--color-surface) px-5 pt-5 pb-3">
          <input
            type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
            placeholder="Search tasks…" aria-label="Search tasks"
            className={cn(fieldClass, "w-full")}
          />
        </div>
        {others === null ? (
          <p className="py-4 text-small text-(--color-text-secondary)">Loading tasks…</p>
        ) : others.length === 0 ? (
          <p className="py-4 text-small text-(--color-text-secondary)">Every open task this season is already in this project.</p>
        ) : matches.length === 0 ? (
          <p className="py-4 text-small text-(--color-text-secondary)">No tasks match “{q}”.</p>
        ) : (
          <ul className="divide-y divide-(--color-border)">
            {matches.map((t) => {
              const cfg = STATUS_CONFIG[t.status];
              return (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-start gap-3 py-2.5">
                    <input type="checkbox" checked={picked.has(t.id)} onChange={() => flip(t.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-(--color-primary)" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm break-words", t.status === "COMPLETE" ? "text-(--color-text-secondary)" : "text-(--color-text-primary)")}>{t.name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-(--color-text-secondary)">
                        <Badge variant={cfg.variant}>{cfg.label}</Badge>
                        {t.subTeam && <SubTeamChip value={t.subTeam} />}
                        {t.projectName && <span className="text-(--color-warning)">In {t.projectName}</span>}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter className="mt-3 items-center justify-end">
          {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} className="mr-auto text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)">Clear</button>}
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={add} isLoading={saving} disabled={picked.size === 0}>
            {picked.size > 0 ? `Add ${picked.size} task${picked.size === 1 ? "" : "s"}` : "Add tasks"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
