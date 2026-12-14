"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  STATUS_CONFIG,
  PRIORITY_CONFIG,
  SUBTEAM_COLORS,
  SUBTEAM_OPTIONS,
  shortDate,
  isOverdue,
} from "@/lib/schedule-helpers";
import { useTodayKey } from "@/components/TodayProvider";
import { TaskModal, clearOpenTaskParam } from "./TaskModal";
import type { ProjectOption, TaskModalData } from "./TaskModal";
import type { TaskStatus } from "@/generated/prisma";
import { subTeamNote } from "@/lib/kanban-style";
import { HealthDot } from "@/components/projects/Health";
import { dueFromProject, effectiveDue, projectHref } from "@/lib/projects";

type SortKey = "name" | "status" | "priority" | "dueDate" | "subTeam" | "project";

/** Project filter: everything, tasks in no project, or one project's id */
const ALL = "";
const NONE = "none";

interface Props {
  tasks: TaskModalData[];
  allTasks: { id: string; name: string; status: string; dueDate?: string | null }[];
  allMembers: { id: string; name: string }[];
  allRobots: { id: string; displayName: string }[];
  /** Open projects, for the filter and the task card's Project picker */
  projects?: ProjectOption[];
  kickoffDate?: string;
  endDate?: string;
}

const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const STATUS_ORDER: Record<string, number> = {
  BLOCKED: 0, IN_PROGRESS: 1, IN_REVIEW: 2, NOT_STARTED: 3, COMPLETE: 4,
};

export function ListView({
  tasks,
  allTasks,
  allMembers,
  allRobots,
  projects = [],
  kickoffDate,
  endDate,
  openTask,
}: Props & { /** Opened on arrival (?task=<id>) */ openTask?: TaskModalData | null }) {
  const router = useRouter();
  const todayKey = useTodayKey();
  const [selectedTask, setSelectedTask] = useState<TaskModalData | null>(openTask ?? null);
  const [filterSubteam, setFilterSubteam] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterProject, setFilterProject] = useState(ALL);
  const [sortKey, setSortKey] = useState<SortKey>("priority");
  const [sortAsc, setSortAsc] = useState(true);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((a) => !a);
    else { setSortKey(key); setSortAsc(true); }
  }

  // Projects to filter by: the open ones, plus any (done) project a listed task is in
  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  for (const t of tasks) if (t.project && !projectNames.has(t.project.id)) projectNames.set(t.project.id, t.project.name);
  const projectFilterOptions = [...projectNames].sort((a, b) => a[1].localeCompare(b[1]));

  // Its own due date, or its project's (YYYY-MM-DD…, "" for none) — sorts like the dates
  const dueKey = (t: TaskModalData) => effectiveDue(t)?.toISOString() ?? "";

  const sorted = [...tasks]
    .filter((t) => {
      if (filterSubteam && t.subTeam !== filterSubteam) return false;
      if (filterStatus && t.status !== filterStatus) return false;
      if (filterProject === NONE && t.project) return false;
      if (filterProject !== ALL && filterProject !== NONE && t.project?.id !== filterProject) return false;
      return true;
    })
    .sort((a, b) => {
      let cmp = 0;
      if (sortKey === "priority") {
        cmp = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
      } else if (sortKey === "status") {
        cmp = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
      } else if (sortKey === "dueDate") {
        cmp = dueKey(a).localeCompare(dueKey(b));
      } else if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "subTeam") {
        cmp = (a.subTeam ?? "").localeCompare(b.subTeam ?? "");
      } else if (sortKey === "project") {
        cmp = (a.project?.name ?? "").localeCompare(b.project?.name ?? "");
      }
      return sortAsc ? cmp : -cmp;
    });

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <span className="text-(--color-text-disabled)"> ↕</span>;
    return <span className="text-(--color-primary)">{sortAsc ? " ↑" : " ↓"}</span>;
  }

  return (
    <div className="space-y-3">
      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={filterSubteam}
          onChange={(e) => setFilterSubteam(e.target.value)}
          className="text-sm rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-2 py-1.5"
        >
          <option value="">All sub-teams</option>
          {SUBTEAM_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="text-sm rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-2 py-1.5"
        >
          <option value="">All statuses</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="BLOCKED">Blocked</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="COMPLETE">Complete</option>
        </select>

        {projectFilterOptions.length > 0 && (
          <select
            value={filterProject}
            onChange={(e) => setFilterProject(e.target.value)}
            aria-label="Project"
            className="text-sm rounded-md border border-(--color-border) bg-(--color-surface) text-(--color-text-primary) px-2 py-1.5 max-w-full"
          >
            <option value={ALL}>All projects</option>
            <option value={NONE}>No project</option>
            {projectFilterOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        )}

        {(filterSubteam || filterStatus || filterProject) && (
          <button
            onClick={() => { setFilterSubteam(""); setFilterStatus(""); setFilterProject(ALL); }}
            className="text-sm text-(--color-text-secondary) hover:text-(--color-danger) transition-colors"
          >
            Clear filters
          </button>
        )}

        <span className="ml-auto text-small text-(--color-text-secondary)">
          {sorted.length} task{sorted.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-(--color-border)">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-(--color-border) bg-(--color-surface-overlay)">
              {(
                [
                  ["name",    "Task"],
                  // Secondary: hidden on small screens
                  ["project", "Project", "hidden md:table-cell"],
                  ["subTeam", "Sub-team"],
                  ["status",  "Status"],
                  ["priority","Priority"],
                  ["dueDate", "Due date"],
                ] as [SortKey, string, string?][]
              ).map(([key, label, cls]) => (
                <th
                  key={key}
                  onClick={() => toggleSort(key)}
                  className={`text-left px-4 py-3 text-label font-semibold text-(--color-text-secondary) cursor-pointer select-none hover:text-(--color-text-primary) transition-colors whitespace-nowrap ${cls ?? ""}`}
                >
                  {label}<SortIcon col={key} />
                </th>
              ))}
              <th className="text-left px-4 py-3 text-label font-semibold text-(--color-text-secondary)">
                Assignees
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-12 text-(--color-text-secondary)">
                  No tasks match your filters
                </td>
              </tr>
            ) : (
              sorted.map((task, i) => {
                const stColor = SUBTEAM_COLORS[task.subTeam ?? ""] ?? "#64748B";
                const statusCfg = STATUS_CONFIG[task.status as TaskStatus];
                const priorityCfg = PRIORITY_CONFIG[task.priority as keyof typeof PRIORITY_CONFIG];
                const overdue = isOverdue({ dueDate: task.dueDate, status: task.status, project: task.project }, todayKey);
                // No due date of its own: due with its project
                const due = effectiveDue(task);
                const fromProject = dueFromProject(task);

                return (
                  <tr
                    key={task.id}
                    onClick={() => setSelectedTask(task)}
                    className={`border-b border-(--color-border) cursor-pointer hover:bg-(--color-surface-overlay) transition-colors ${
                      i % 2 === 0 ? "" : "bg-(--color-surface-overlay)/30"
                    }`}
                  >
                    <td className="px-4 py-3" style={{ borderLeftColor: stColor, borderLeftWidth: "3px" }}>
                      <span className="font-medium text-(--color-text-primary)">
                        {task.isMilestone && <span className="text-(--color-primary) mr-1">◆</span>}
                        {task.name}
                      </span>
                      {/* Small screens hide the Project column: show it under the name */}
                      {task.project && (
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-(--color-text-secondary) md:hidden">
                          <HealthDot health={task.project.health} />
                          <span className="truncate">{task.project.name}</span>
                        </span>
                      )}
                    </td>
                    <td className="hidden md:table-cell px-4 py-3 max-w-56">
                      {task.project ? (
                        <p className="text-small">
                          {/* Opens the project, not the task */}
                          <Link
                            href={projectHref(task.project.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex max-w-full items-center gap-1.5 text-(--color-text-primary) hover:text-(--color-primary) hover:underline"
                          >
                            <HealthDot health={task.project.health} />
                            <span className="min-w-0 truncate">{task.project.name}</span>
                          </Link>
                        </p>
                      ) : (
                        <span className="text-(--color-text-disabled)">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {task.subTeam ? (
                        <span className="rounded px-1.5 py-0.5 text-xs font-semibold text-[#1f2430]" style={{ backgroundColor: subTeamNote(stColor) }}>
                          {task.subTeam.replace(/_/g, " ")}
                        </span>
                      ) : (
                        <span className="text-(--color-text-disabled)">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusCfg?.variant ?? "neutral"}>
                        {statusCfg?.label ?? task.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={priorityCfg?.variant ?? "neutral"}>
                        {priorityCfg?.label ?? task.priority}
                      </Badge>
                    </td>
                    <td
                      className={`px-4 py-3 text-sm whitespace-nowrap ${overdue ? "text-(--color-danger) font-medium" : "text-(--color-text-secondary)"}`}
                      title={fromProject ? `No date of its own: due with ${task.project?.name}` : undefined}
                    >
                      {fromProject && <span className={overdue ? "" : "opacity-75"}>by </span>}
                      {due ? shortDate(due) : "—"}
                      {overdue && " ⚠"}
                    </td>
                    <td className="px-4 py-3">
                      {task.assignees.length > 0 ? (
                        <div className="flex -space-x-1.5">
                          {task.assignees.slice(0, 4).map((a) => (
                            <div
                              key={a.id}
                              title={a.name}
                              className="w-6 h-6 rounded-full border-2 border-(--color-surface) flex items-center justify-center text-xs font-bold text-white"
                              style={{ backgroundColor: "var(--color-primary)" }}
                            >
                              {a.name[0].toUpperCase()}
                            </div>
                          ))}
                          {task.assignees.length > 4 && (
                            <div className="w-6 h-6 rounded-full border-2 border-(--color-surface) bg-(--color-surface-overlay) flex items-center justify-center text-xs text-(--color-text-secondary)">
                              +{task.assignees.length - 4}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-(--color-text-disabled) text-xs">Unassigned</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedTask && (
        <TaskModal
          task={selectedTask}
          allTasks={allTasks}
          allMembers={allMembers}
          allRobots={allRobots}
          projects={projects}
          kickoffDate={kickoffDate}
          endDate={endDate}
          onClose={() => { setSelectedTask(null); clearOpenTaskParam(); }}
          onUpdated={() => {
            setSelectedTask(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

