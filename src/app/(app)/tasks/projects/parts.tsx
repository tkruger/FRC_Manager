// Small pieces shared by the projects list and a project's page (server and client — no hooks).

import { HEALTH_CONFIG, type HealthSuggestion } from "@/lib/projects";
import { SUBTEAM_COLORS, SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";

/** Header actions (see page-actions.ts) */
export const NEW_PROJECT_ACTION = "project-new";
export const EDIT_PROJECT_ACTION = "project-edit";
export const PROJECT_DONE_ACTION = "project-done";
export const DELETE_PROJECT_ACTION = "project-delete";

export const subTeamLabel = (v: string) => SUBTEAM_OPTIONS.find((o) => o.value === v)?.label ?? v.replace(/_/g, " ");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 days ago" */
export function timeAgo(at: Date | string, now: Date = new Date()): string {
  const hours = Math.floor((now.getTime() - new Date(at).getTime()) / 3_600_000);
  if (hours < 1) return "just now";
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${plural(days, "day")} ago`;
  if (days < 60) return `${plural(Math.floor(days / 7), "week")} ago`;
  return `${plural(Math.floor(days / 30), "month")} ago`;
}

/** "12 days left", "Due today", "3 days past due" (from daysLeft) */
export function leftText(days: number): string {
  if (days === 0) return "Due today";
  if (days > 0) return `${plural(days, "day")} left`;
  return `${plural(-days, "day")} past due`;
}

/** A sub-team as a small colored chip */
export function SubTeamChip({ value }: { value: string }) {
  const hex = SUBTEAM_COLORS[value] ?? "#64748B";
  return (
    <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold text-[#1f2430]" style={{ backgroundColor: `color-mix(in srgb, ${hex} 38%, #fff)` }}>
      {subTeamLabel(value)}
    </span>
  );
}

/** Tasks done out of the total, as a bar */
export function ProgressLine({ done, total, fraction, byHours, blocked, className }: {
  done: number;
  total: number;
  fraction: number;
  byHours: boolean;
  blocked: number;
  className?: string;
}) {
  const pct = Math.round(fraction * 100);
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between gap-2 text-small text-(--color-text-secondary)">
        <span>
          {total === 0 ? "No tasks yet" : `${done} of ${plural(total, "task")} done`}
          {blocked > 0 && <span className="text-(--color-danger)"> · {blocked} blocked</span>}
        </span>
        {total > 0 && <span className="whitespace-nowrap">{pct}%{byHours && " by hours"}</span>}
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-(--color-surface-overlay)"
        role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tasks done"
      >
        <div className="h-full rounded-full bg-(--color-success) transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** "Suggested: At risk — 40% done, 70% of the time used" */
export function SuggestionText({ suggested, className }: { suggested: HealthSuggestion; className?: string }) {
  const c = HEALTH_CONFIG[suggested.health];
  return (
    // Not cn(): tailwind-merge would drop text-small as a clash with the text color
    <p className={`text-small text-(--color-text-secondary) ${className ?? ""}`}>
      Suggested: <span className="font-medium" style={{ color: c.color }}>{c.label}</span> — {suggested.reason}
    </p>
  );
}
