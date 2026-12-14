"use client";

// The projects list's sub-team filter (kept in the URL), and the empty state's New project button.

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { firePageAction } from "@/components/page-actions";
import { SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { cn } from "@/lib/utils";
import { NEW_PROJECT_ACTION } from "./parts";

export function ProjectFilters({ subTeam, children }: { subTeam: string | null; children?: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();

  function pick(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set("subTeam", value); else params.delete("subTeam");
    const qs = params.toString();
    start(() => router.push(`${pathname}${qs ? `?${qs}` : ""}`));
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <select
        value={subTeam ?? ""}
        onChange={(e) => pick(e.target.value)}
        aria-label="Show projects for sub-team"
        className={cn(
          "h-9 rounded-md border bg-(--color-surface) px-2.5 text-sm text-(--color-text-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/30",
          subTeam ? "border-(--color-primary)" : "border-(--color-border)",
          pending && "opacity-50",
        )}
      >
        <option value="">All sub-teams</option>
        {SUBTEAM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {subTeam && (
        <button type="button" onClick={() => pick("")} className="text-sm text-(--color-text-secondary) hover:text-(--color-danger) transition-colors">
          Clear
        </button>
      )}
      {children && <div className="ml-auto text-small text-(--color-text-secondary)">{children}</div>}
    </div>
  );
}

/** Opens the New project dialog (mounted on the page) */
export function NewProjectButton() {
  return <Button size="sm" onClick={() => firePageAction(NEW_PROJECT_ACTION)}>+ New project</Button>;
}
