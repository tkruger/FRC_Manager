"use client";

// What the project page's header buttons do: Edit, Mark done / Reopen, Delete.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { usePageAction } from "@/components/page-actions";
import { deleteProjectAction, setProjectDoneAction } from "@/app/actions/projects";
import { ProjectFormDialog, type ProjectFormValues } from "../ProjectForm";
import { DELETE_PROJECT_ACTION, EDIT_PROJECT_ACTION, PROJECT_DONE_ACTION } from "../parts";

export function ProjectActions({ project, members, robots, meId, taskCount, openCount, undatedCount, done }: {
  project: ProjectFormValues;
  members: { id: string; name: string }[];
  robots: { id: string; displayName: string }[];
  meId: string;
  taskCount: number;
  openCount: number;
  /** Tasks with no due date of their own (they lose it if the project goes) */
  undatedCount: number;
  done: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [busy, start] = useTransition();

  usePageAction(PROJECT_DONE_ACTION, () => {
    if (busy) return;
    if (!done && openCount > 0 && !confirm(`${openCount} task${openCount === 1 ? " is" : "s are"} still open. Mark ${project.name} done anyway?`)) return;
    start(async () => {
      const res = await setProjectDoneAction(project.id, !done);
      if (!res.success) { toast.error(res.error); return; }
      toast.success(res.message ?? (done ? "Project reopened." : "Project marked done."));
      router.refresh();
    });
  });
  usePageAction(DELETE_PROJECT_ACTION, () => setDeleting(true));

  function remove(withTasks: boolean) {
    start(async () => {
      const res = await deleteProjectAction(project.id, withTasks);
      if (!res.success) { toast.error(res.error); return; }
      toast.success(res.message ?? "Project deleted.");
      router.push("/tasks/projects");
    });
  }

  const s = taskCount === 1 ? "" : "s";
  return (
    <>
      <ProjectFormDialog action={EDIT_PROJECT_ACTION} project={project} members={members} robots={robots} meId={meId} />

      <Dialog open={deleting} onOpenChange={(o) => { if (!busy) setDeleting(o); }}>
        <DialogContent title={`Delete ${project.name}?`} description="The project can't be brought back.">
          {taskCount > 0 ? (
            <div className="space-y-3">
              <p className="text-body text-(--color-text-primary)">Also delete its {taskCount} task{s}?</p>
              <p className="text-small text-(--color-text-secondary)">
                Kept tasks stay on the board, just not in a project. {undatedNote(taskCount, undatedCount)}
              </p>
              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={() => remove(false)} disabled={busy}>No, keep the task{s}</Button>
                <Button variant="danger" onClick={() => remove(true)} isLoading={busy}>Yes, delete {taskCount === 1 ? "it" : "them"} too</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setDeleting(false)} disabled={busy}>Cancel</Button>
              <Button variant="danger" onClick={() => remove(false)} isLoading={busy}>Delete project</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Tasks due with the project have no due date once it's gone */
function undatedNote(total: number, undated: number): string {
  if (undated === 0) return "";
  if (total === 1) return "It has no date of its own, so it won't have a due date.";
  if (undated === total) return "None of them has a date of its own, so they won't have due dates.";
  return `${undated} of them ${undated === 1 ? "has no date of its own, so it won't have" : "have no date of their own, so they won't have"} a due date.`;
}
