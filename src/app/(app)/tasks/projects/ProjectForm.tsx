"use client";

// New project / Edit project, in a dialog (a sheet on phones). Opened by a header action.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { LinkedDates } from "@/components/ui/linked-dates";
import { MarkdownEditor } from "@/components/markdown/MarkdownEditor";
import { toast } from "@/components/ui/toast";
import { usePageAction } from "@/components/page-actions";
import { SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { projectHref } from "@/lib/projects";
import { createProjectAction, updateProjectAction, type ProjectInput } from "@/app/actions/projects";

/** A project's fields as the form edits them (dates as YYYY-MM-DD) */
export interface ProjectFormValues {
  id: string;
  name: string;
  details: string | null;
  subTeam: string | null;
  robotId: string | null;
  ownerId: string | null;
  startDate: string | null;
  dueDate: string;
}

type Option = { id: string; name: string };

export function ProjectFormDialog({ action, project, members, robots, meId }: {
  /** The header action that opens it */
  action: string;
  /** Editing this project (otherwise a new one) */
  project?: ProjectFormValues;
  members: Option[];
  robots: { id: string; displayName: string }[];
  meId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  usePageAction(action, () => { setError(null); setOpen(true); });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const input: ProjectInput = {
      name:      text("name"),
      details:   text("details") || null,
      subTeam:   (text("subTeam") || null) as ProjectInput["subTeam"],
      robotId:   text("robotId") || null,
      ownerId:   text("ownerId") || null,
      startDate: text("startDate") || null,
      dueDate:   text("dueDate"),
    };
    setError(null);
    start(async () => {
      if (project) {
        const res = await updateProjectAction(project.id, input);
        if (!res.success) { setError(res.error); return; }
        toast.success(res.message ?? "Project saved.");
        setOpen(false);
        router.refresh();
      } else {
        const res = await createProjectAction(input);
        if (!res.success) { setError(res.error); return; }
        toast.success(`${input.name} created`);
        setOpen(false);
        router.push(projectHref(res.projectId));
      }
    });
  }

  const idp = project ? "edit-project" : "new-project";
  // The owner picker: the current owner if still on the team, else me for a new project
  const ownerDefault = project
    ? (members.some((m) => m.id === project.ownerId) ? project.ownerId! : "")
    : meId;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) setOpen(o); }}>
      <DialogContent
        title={project ? "Edit project" : "New project"}
        description={project ? undefined : "A body of work with its own due date. Its tasks are due then unless they have dates of their own."}
        className="sm:max-w-xl"
      >
        <form onSubmit={submit} className="space-y-4">
          <Field id={`${idp}-name`} name="name" label="Name" required maxLength={200} autoFocus={!project}
            defaultValue={project?.name ?? ""} placeholder="e.g. Intake, Drivetrain, Pit display" />

          <div className="grid grid-cols-2 gap-3">
            <Field id={`${idp}-start`} name="startDate" type="date" label="Start date" defaultValue={project?.startDate ?? ""} hint="Optional" />
            <Field id={`${idp}-due`} name="dueDate" type="date" label="Due date" required defaultValue={project?.dueDate ?? ""} />
            <LinkedDates start="startDate" end="dueDate" />
          </div>

          <Select
            id={`${idp}-owner`} name="ownerId" label="Owner" defaultValue={ownerDefault}
            hint="The owner keeps its status up to date."
            options={[
              ...(project ? [{ value: "", label: "No owner" }] : []),
              ...members.map((m) => ({ value: m.id, label: m.id === meId ? `${m.name} (me)` : m.name })),
            ]}
          />

          <div className={robots.length > 0 ? "grid gap-3 sm:grid-cols-2" : undefined}>
            <Select
              id={`${idp}-subteam`} name="subTeam" label="Sub-team" defaultValue={project?.subTeam ?? ""}
              placeholder="Several sub-teams" options={SUBTEAM_OPTIONS}
            />
            {robots.length > 0 && (
              <Select
                id={`${idp}-robot`} name="robotId" label="Robot" defaultValue={project?.robotId ?? ""}
                placeholder="Any robot" options={robots.map((r) => ({ value: r.id, label: r.displayName }))}
              />
            )}
          </div>
          <p className="-mt-2 text-small text-(--color-text-secondary)">New tasks added to the project start with these. Its tasks can still be on any sub-team.</p>

          <MarkdownEditor name="details" label="Details" defaultValue={project?.details ?? ""} rows={5} />

          {error && <p role="alert" className="text-sm text-(--color-danger)">{error}</p>}

          <DialogFooter className="justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" isLoading={saving}>{project ? "Save" : "Create project"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
