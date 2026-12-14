"use client";

// "How's <project> going?" — shown after someone who can set a project's status finishes one
// of its tasks. Any task screen opens it with showProjectPrompt(result.projectPrompt);
// <ProjectPromptHost /> (in the tasks layout) draws it.

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ProjectHealth } from "@/generated/prisma";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { HEALTH_CONFIG, projectHref, type ProjectPrompt } from "@/lib/projects";
import { setProjectDoneAction, setProjectHealthAction } from "@/app/actions/projects";
import { HealthPicker } from "./Health";

type Listener = (p: ProjectPrompt) => void;
const listeners = new Set<Listener>();

/** Ask how a project is going (does nothing when there's nothing to ask) */
export function showProjectPrompt(prompt: ProjectPrompt | null | undefined) {
  if (!prompt) return;
  for (const l of listeners) l(prompt);
}

export function ProjectPromptHost() {
  const [prompt, setPrompt] = useState<ProjectPrompt | null>(null);
  useEffect(() => {
    const l: Listener = (p) => setPrompt(p);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!prompt) return null;
  return <ProjectStatusDialog key={`${prompt.projectId}-${prompt.done}`} prompt={prompt} onClose={() => setPrompt(null)} />;
}

/** The dialog itself — also opened from a project's page ("Update status") */
export function ProjectStatusDialog({ prompt, onClose }: { prompt: ProjectPrompt; onClose: () => void }) {
  const router = useRouter();
  const [health, setHealth] = useState<ProjectHealth>(prompt.allDone ? "ON_TRACK" : prompt.health);
  const [note, setNote] = useState(prompt.healthNote ?? "");
  const [markDone, setMarkDone] = useState(prompt.allDone);
  const [saving, start] = useTransition();

  function save() {
    start(async () => {
      const res = await setProjectHealthAction(prompt.projectId, health, note || null);
      if (!res.success) { toast.error(res.error); return; }
      if (markDone) {
        const d = await setProjectDoneAction(prompt.projectId, true);
        if (!d.success) { toast.error(d.error); return; }
      }
      toast.success(markDone ? `${prompt.name} is done` : `${prompt.name}: ${HEALTH_CONFIG[health].label}`);
      router.refresh();
      onClose();
    });
  }

  const s = prompt.suggested;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        title={prompt.allDone ? `Every task in ${prompt.name} is done` : `How's ${prompt.name} going?`}
        description={`${prompt.done} of ${prompt.total} task${prompt.total === 1 ? "" : "s"} done`}
      >
        <div className="space-y-4">
          {prompt.allDone && (
            <label className="flex items-start gap-2.5 rounded-md bg-(--color-success)/10 px-3 py-2.5 text-sm text-(--color-text-primary) cursor-pointer">
              <input type="checkbox" checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} className="mt-0.5 h-4 w-4 accent-(--color-success)" />
              <span>Mark the project done</span>
            </label>
          )}
          <HealthPicker value={health} onChange={setHealth} suggested={prompt.allDone ? null : s.health} disabled={saving} />
          {!prompt.allDone && (
            <p className="text-small text-(--color-text-secondary)">
              Suggested <span className="font-medium" style={{ color: HEALTH_CONFIG[s.health].color }}>{HEALTH_CONFIG[s.health].label}</span> — {s.reason}.
            </p>
          )}
          <div>
            <label htmlFor="project-health-note" className="block text-sm font-medium text-(--color-text-primary) mb-1.5">
              Note <span className="font-normal text-(--color-text-secondary)">(optional)</span>
            </label>
            <input
              id="project-health-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Waiting on gearbox parts"
              className="w-full h-10 rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Link href={projectHref(prompt.projectId)} onClick={onClose} className="text-sm text-(--color-secondary) hover:underline">Open project</Link>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose} disabled={saving}>Skip</Button>
              <Button onClick={save} isLoading={saving}>Save</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
