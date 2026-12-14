"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ProjectHealth } from "@/generated/prisma";
import { SUBTEAM_COLORS, SUBTEAM_OPTIONS, shortDate } from "@/lib/schedule-helpers";
import { STICKY_COLORS, subTeamNote } from "@/lib/kanban-style";
import { HEALTH_CONFIG, HEALTH_OPTIONS } from "@/lib/projects";
import { HealthDot } from "@/components/projects/Health";

// Tasks with no sub-team (OTHER): "Any team", on yellow — the color their sticky notes have on the board
const SUBTEAM_NAME: Record<string, string> = { ...Object.fromEntries(SUBTEAM_OPTIONS.map((o) => [o.value, o.label])), OTHER: "Any team" };
const ANY_TEAM = { note: STICKY_COLORS[0].hex, bar: "#EAB308" };

const STORAGE_KEY = "frc-schedule-progress-collapsed";

interface Props {
  kickoffDate: string;
  endDate: string;
  daysToEnd: number;
  /** Countdown to the next competition, e.g. { name: "Week1", days: 12 } */
  nextCompetition?: { name: string; days: number } | null;
  buildProgress: number;
  totalTasks: number;
  completeTasks: number;
  subteamStats: Record<string, { total: number; done: number }>;
  /** Open projects by status (none: the line is hidden) */
  projectStats?: Record<ProjectHealth, number> | null;
}

export function SeasonProgressBar({
  kickoffDate,
  endDate,
  daysToEnd,
  nextCompetition,
  buildProgress,
  totalTasks,
  completeTasks,
  subteamStats,
  projectStats,
}: Props) {
  const projectCounts = projectStats ? HEALTH_OPTIONS.filter((h) => projectStats[h] > 0) : [];
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setCollapsed(localStorage.getItem(STORAGE_KEY) === "true");
    setMounted(true);
  }, []);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem(STORAGE_KEY, String(next));
  }

  return (
    <div className={`card py-3 px-4${!mounted ? " invisible" : ""}`}>
      {/* Always-visible summary row — entire row is the toggle */}
      <button
        onClick={toggle}
        title={collapsed ? "Expand season progress" : "Collapse season progress"}
        aria-expanded={!collapsed}
        className="w-full flex items-center justify-between gap-4 text-left group"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          <p className="text-small text-(--color-text-secondary) whitespace-nowrap">
            Starts {shortDate(new Date(kickoffDate))} → Ends {shortDate(new Date(endDate))}
            {daysToEnd >= 0
              ? <span className="ml-1 font-medium text-(--color-text-primary)">· {daysToEnd}d left</span>
              : <span className="ml-1 font-medium text-(--color-warning)">· ended {Math.abs(daysToEnd)}d ago</span>}
          </p>
          {nextCompetition && (
            // Competition names can be long — trim with "…" rather than widen the page
            <p className="text-small text-(--color-text-secondary) whitespace-nowrap max-w-full truncate" title={nextCompetition.name}>
              Next: <span className="font-medium text-(--color-text-primary)">{nextCompetition.name}</span>
              {" · "}{nextCompetition.days <= 0 ? "now" : `${nextCompetition.days}d`}
            </p>
          )}
          <p className="text-small font-medium text-(--color-text-primary) whitespace-nowrap">
            {completeTasks}/{totalTasks} tasks complete
          </p>
        </div>

        <svg
          viewBox="0 0 16 16"
          className={`shrink-0 w-3.5 h-3.5 text-(--color-text-secondary) group-hover:text-(--color-text-primary) transition-all duration-200 ${collapsed ? "" : "rotate-180"}`}
          fill="currentColor"
        >
          <path d="M8 10.5a.75.75 0 01-.53-.22l-4-4a.75.75 0 111.06-1.06L8 8.69l3.47-3.47a.75.75 0 111.06 1.06l-4 4A.75.75 0 018 10.5z" />
        </svg>
      </button>

      {/* How the open projects are going (outside the toggle: a link can't sit in a button) */}
      {projectCounts.length > 0 && (
        <p className="mt-1 text-small text-(--color-text-secondary)">
          <Link href="/tasks/projects?mine=0" className="inline-flex flex-wrap items-center gap-x-1.5 hover:text-(--color-text-primary)">
            <span className="font-medium text-(--color-text-primary)">Projects:</span>
            {projectCounts.map((h, i) => (
              <span key={h} className="inline-flex items-center gap-1 whitespace-nowrap">
                {i > 0 && <span aria-hidden="true">·</span>}
                <HealthDot health={h} />
                {projectStats![h]} {HEALTH_CONFIG[h].label.toLowerCase()}
              </span>
            ))}
            <span aria-hidden="true">→</span>
          </Link>
        </p>
      )}

      {/* Collapsible body */}
      {!collapsed && (
        <div className="mt-3 space-y-3">
          {/* Progress bar */}
          <div className="w-full h-2 rounded-full bg-(--color-surface-overlay) overflow-hidden">
            <div
              className="h-full rounded-full bg-(--color-primary) transition-all"
              style={{ width: `${buildProgress}%` }}
            />
          </div>

          {/* Sub-team breakdown */}
          {Object.keys(subteamStats).length > 0 && (
            <div className="pt-2 border-t border-(--color-border) grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {Object.entries(subteamStats).map(([st, s]) => {
                const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
                const color = st === "OTHER" ? ANY_TEAM.bar : SUBTEAM_COLORS[st] ?? "#64748B";
                const note  = st === "OTHER" ? ANY_TEAM.note : subTeamNote(color);
                return (
                  <div key={st}>
                    <div className="flex justify-between text-small mb-1">
                      <span style={{ backgroundColor: note }} title={SUBTEAM_NAME[st] ?? st} className="min-w-0 truncate rounded px-1.5 text-xs font-semibold leading-5 text-[#1f2430]">{SUBTEAM_NAME[st] ?? st.replace(/_/g, " ")}</span>
                      <span className="text-(--color-text-secondary) shrink-0 ml-1">{s.done}/{s.total}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-(--color-surface-overlay)">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

