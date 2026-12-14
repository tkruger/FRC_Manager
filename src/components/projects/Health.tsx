"use client";

// A project's On track / At risk / Off track status: the pill, and the picker to change it.

import type { ProjectHealth } from "@/generated/prisma";
import { HEALTH_CONFIG, HEALTH_OPTIONS } from "@/lib/projects";
import { cn } from "@/lib/utils";

/** The status as a colored pill ("At risk" — .badge draws the dot) */
export function HealthBadge({ health, className }: { health: ProjectHealth; className?: string }) {
  const c = HEALTH_CONFIG[health];
  return <span className={cn("badge", `badge-${c.variant}`, "whitespace-nowrap", className)}>{c.label}</span>;
}

/** A small colored dot for a project's status (on task cards) */
export function HealthDot({ health, className }: { health: ProjectHealth; className?: string }) {
  return (
    <span
      title={HEALTH_CONFIG[health].label}
      aria-label={HEALTH_CONFIG[health].label}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", className)}
      style={{ background: HEALTH_CONFIG[health].color }}
    />
  );
}

/** Three buttons — On track / At risk / Off track — with the suggested one marked */
export function HealthPicker({ value, onChange, suggested, disabled }: {
  value: ProjectHealth;
  onChange: (h: ProjectHealth) => void;
  suggested?: ProjectHealth | null;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Project status" className="grid grid-cols-3 gap-2">
      {HEALTH_OPTIONS.map((h) => {
        const c = HEALTH_CONFIG[h];
        const on = value === h;
        return (
          <button
            key={h} type="button" role="radio" aria-checked={on} disabled={disabled}
            onClick={() => onChange(h)}
            className={cn(
              "relative flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-sm font-medium transition-colors disabled:opacity-50",
              on ? "text-(--color-text-primary)" : "border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)",
            )}
            style={on ? { borderColor: c.color, background: `color-mix(in srgb, ${c.color} 14%, transparent)` } : undefined}
          >
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
            {c.label}
            {suggested === h && <span className="text-[11px] font-normal text-(--color-text-secondary)">suggested</span>}
          </button>
        );
      })}
    </div>
  );
}
