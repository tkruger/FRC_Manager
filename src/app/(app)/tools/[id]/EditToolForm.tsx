"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { moveToolToNewGroupAction, updateToolAction } from "@/app/actions/tools";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { TOOL_TYPE_OPTIONS } from "@/lib/tools/folders";
import type { GroupOption } from "../tool-helpers";
import { UnitFields, type UnitValues } from "./UnitFields";

const NEW = "__new__";

export interface EditableTool extends UnitValues {
  id: string;
  groupId: string;
  /** The group's name */
  name: string;
}

type SaveResult = { success: boolean; error?: string; movedTo?: string };

/**
 * Edit one tool (editors): what it has of its own, and which tool group it's in. The group's
 * settings (name, certification, maintenance, cost) are edited on the group's page.
 */
export function EditToolForm({ tool, groups = [], onSaved }: {
  tool: EditableTool;
  /** The team's tool groups, to move it to another */
  groups?: GroupOption[];
  onSaved?: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [target, setTarget] = useState(tool.groupId);
  const [newName, setNewName] = useState("");

  const [state, action, pending] = useActionState(async (prev: SaveResult | null, fd: FormData): Promise<SaveResult> => {
    const makeNew = fd.get("groupId") === NEW;
    const name = String(fd.get("newGroupName") ?? "").trim();
    if (makeNew) fd.delete("groupId");
    const res = await updateToolAction(tool.id, prev, fd);
    if (!res.success) return res;
    if (makeNew && name) {
      const moved = await moveToolToNewGroupAction(tool.id, name);
      if (!moved.success) return { success: false, error: `Saved, but it didn't move: ${moved.error ?? "try again."}` };
      return { success: true, movedTo: name };
    }
    const to = fd.get("groupId");
    return { success: true, movedTo: to && to !== tool.groupId ? groups.find((g) => g.id === to)?.name : undefined };
  }, null);

  const handled = useRef(state);
  useEffect(() => {
    if (handled.current === state || !state?.success) return;
    handled.current = state;
    toast.success(state.movedTo ? `Saved and moved to ${state.movedTo}` : "Tool saved");
    onSaved?.();
    router.refresh();
  }, [state, router, onSaved]);

  // Sent by hand so a failed save keeps what was typed
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  }

  // Its group is listed even when it isn't among `groups` (an archived group)
  const list = groups.some((g) => g.id === tool.groupId) ? groups
    : [{ id: tool.groupId, name: tool.name, toolType: "", subcategoryName: null, units: 0 }, ...groups];
  const sections = [
    ...TOOL_TYPE_OPTIONS.map((f) => ({ label: f.label, groups: list.filter((g) => g.toolType === f.value) })),
    { label: "Other groups", groups: list.filter((g) => !TOOL_TYPE_OPTIONS.some((f) => f.value === g.toolType)) },
  ].filter((s) => s.groups.length > 0);

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-2">
        <label htmlFor={`${id}-group`} className="block text-sm font-medium text-(--color-text-primary)">Tool group</label>
        <select id={`${id}-group`} name="groupId" value={target} onChange={(e) => setTarget(e.target.value)}
          className={cn(
            "flex h-11 w-full rounded-md border px-3 text-sm bg-(--color-surface) text-(--color-text-primary)",
            "border-(--color-border) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20",
          )}>
          {sections.map((s) => (
            <optgroup key={s.label} label={s.label}>
              {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.id === tool.groupId ? " (now)" : ""}</option>)}
            </optgroup>
          ))}
          <option value={NEW}>+ New tool group…</option>
        </select>
        {target === NEW ? (
          <Field id={`${id}-new`} label="New tool group name" name="newGroupName" required maxLength={300} autoFocus
            value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Impact driver"
            hint={`It starts with ${tool.name}'s folder and settings. Change them on its page.`} />
        ) : (
          <p className="text-small text-(--color-text-secondary)">
            {target === tool.groupId
              ? "Only this tool moves when you pick another group. It takes that group's name and settings."
              : "This tool will move to that group and take its name and settings."}
          </p>
        )}
      </div>

      <UnitFields unit={tool} />

      {state && !state.success && (
        <p role="alert" className="rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-4 py-3 text-sm text-(--color-danger)">{state.error}</p>
      )}
      <Button type="submit" isLoading={pending}>Save changes</Button>
    </form>
  );
}
