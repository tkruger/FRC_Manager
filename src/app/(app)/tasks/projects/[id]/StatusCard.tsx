"use client";

// A project's status: what it is, the note, who set it and when, what the app suggests — and
// for its owner and the leads, "Update status". Opens by itself from a notification (?status=1).

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HealthBadge } from "@/components/projects/Health";
import { ProjectStatusDialog } from "@/components/projects/ProjectPrompt";
import type { ProjectPrompt } from "@/lib/projects";
import { SuggestionText } from "../parts";

export function StatusCard({ prompt, canManage, openOnLoad, updated, doneOn, children }: {
  prompt: ProjectPrompt;
  canManage: boolean;
  /** May ask when the link has ?status=1 (from a notification): can manage it and it isn't done */
  openOnLoad: boolean;
  /** "Updated 3 days ago by Alex" (null: never set) */
  updated: string | null;
  /** When it was marked done ("Dec 5"), or null while open */
  doneOn: string | null;
  /** The progress bar */
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  // ?status=1 (a notification) asks each time it's followed — also when already on this page
  const asked = useSearchParams().get("status") === "1" && openOnLoad;
  const [manual, setManual] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (!asked && dismissed) setDismissed(false);
  const open = manual || (asked && !dismissed);

  function close() {
    setManual(false);
    setDismissed(true);
    // Drop ?status=1 so a reload doesn't ask again
    if (window.location.search.includes("status=")) window.history.replaceState(null, "", pathname);
  }

  return (
    <section className="card space-y-4" aria-label="Status">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-label uppercase tracking-wide text-(--color-text-secondary)">Status</p>
          <div className="flex flex-wrap items-center gap-2">
            {doneOn ? <Badge variant="success">Done {doneOn}</Badge> : <HealthBadge health={prompt.health} />}
          </div>
          {prompt.healthNote && <p className="text-sm text-(--color-text-primary) break-words">“{prompt.healthNote}”</p>}
          <p className="text-small text-(--color-text-secondary)">{updated ?? "Not updated yet"}</p>
        </div>
        {canManage && !doneOn && (
          <Button size="sm" variant="outline" onClick={() => setManual(true)}>Update status</Button>
        )}
      </div>
      {!doneOn && <SuggestionText suggested={prompt.suggested} />}
      {children}
      {open && <ProjectStatusDialog prompt={prompt} onClose={close} />}
    </section>
  );
}
