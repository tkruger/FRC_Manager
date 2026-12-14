"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { usePageAction } from "@/components/page-actions";
import { cn } from "@/lib/utils";
import { MAX_UNITS, TOOL_TYPE_OPTIONS, toolTypeLabel, unitCount } from "@/lib/tools/folders";
import {
  addToolUnitsAction, mergeToolGroupsAction, restoreToolGroupAction, retireToolGroupAction, updateToolGroupAction,
} from "@/app/actions/tool-groups";
import { ToolGroupFields, type GroupSettings } from "../../ToolGroupPicker";
import type { GroupOption, SubcategoryOption } from "../../tool-helpers";
import { GROUP_ACTIONS } from "./group-actions";

// The tool group page's header actions. Each listens for its page action (the header button or
// the ⋯ menu item) and opens its window.

const errorBox = "rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-3 py-2 text-sm text-(--color-danger)";

/** "+ Add another": more of this tool, with the next TOOL numbers (any member) */
export function AddAnotherDialog({ groupId, groupName }: { groupId: string; groupName: string }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  usePageAction(GROUP_ACTIONS.add, () => { setError(null); setOpen(true); });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const count = Number(new FormData(e.currentTarget).get("count")) || 1;
    setError(null);
    start(async () => {
      const res = await addToolUnitsAction(groupId, count);
      if (!res.success) { setError(res.error ?? "Couldn't add them. Try again."); return; }
      const tags = res.tags ?? [];
      toast.success(tags.length > 3 ? `Added ${unitCount(tags.length)}: ${tags[0]} to ${tags[tags.length - 1]}` : `Added ${tags.join(", ")}`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={`Add another ${groupName}`}
        description="Each one gets the next TOOL number and copies the newest one's manufacturer, model, space and home location.">
        <form onSubmit={submit} className="space-y-4">
          <Field id={`${id}-count`} label="How many" name="count" type="number" inputMode="numeric" min="1" max={MAX_UNITS} defaultValue={1} required autoFocus />
          <p className="text-small text-(--color-text-secondary)">
            Different serial, condition or photo? Change it on each tool afterwards, or{" "}
            <Link href={`/tools/new?group=${groupId}`} className="font-medium text-(--color-secondary) hover:underline">add with all the details</Link>.
          </p>
          {error && <p role="alert" className={errorBox}>{error}</p>}
          <DialogFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" isLoading={pending}>Add</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Edit the group's settings (editors): every tool in it follows */
export function EditGroupDialog({ group, subcategories, vendors }: {
  group: GroupSettings & { id: string };
  subcategories: SubcategoryOption[];
  vendors: string[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  usePageAction(GROUP_ACTIONS.edit, () => { setError(null); setOpen(true); });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const res = await updateToolGroupAction(group.id, null, fd);
      if (!res.success) { setError(res.error ?? "Couldn't save. Try again."); return; }
      toast.success("Tool group saved");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title="Edit tool group" description="Every tool in the group shares these settings." className="sm:max-w-xl">
        <form onSubmit={submit} className="space-y-4">
          <ToolGroupFields subcategories={subcategories} group={group} ordering vendors={vendors} />
          {error && <p role="alert" className={errorBox}>{error}</p>}
          <DialogFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" isLoading={pending}>Save changes</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Merge this group into another (two names for the same tool), then go to the kept one */
export function MergeGroupDialog({ group, groups }: {
  group: { id: string; name: string; units: number };
  /** The team's other groups (archived ones too) */
  groups: GroupOption[];
}) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [into, setInto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  usePageAction(GROUP_ACTIONS.merge, () => { setError(null); setInto(""); setOpen(true); });

  const others = groups.filter((g) => g.id !== group.id);
  const sections = TOOL_TYPE_OPTIONS
    .map((f) => ({ label: f.label, groups: others.filter((g) => g.toolType === f.value) }))
    .filter((s) => s.groups.length > 0);
  const target = others.find((g) => g.id === into);

  function merge() {
    if (!target) return;
    if (!confirm(`Merge ${group.name} into ${target.name}? ${group.name} is removed and can't be brought back.`)) return;
    setError(null);
    start(async () => {
      const res = await mergeToolGroupsAction(group.id, target.id);
      if (!res.success) { setError(res.error ?? "Couldn't merge them. Try again."); return; }
      toast.success(`Merged into ${target.name}`);
      setOpen(false);
      router.push(`/tools/groups/${target.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={`Merge ${group.name} into…`} description="For two groups that are really the same tool.">
        <div className="space-y-4">
          {others.length === 0 ? (
            <p className="text-sm text-(--color-text-secondary)">There&apos;s no other tool group to merge with yet.</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor={`${id}-into`} className="block text-sm font-medium text-(--color-text-primary)">Keep this tool group</label>
                <select id={`${id}-into`} value={into} onChange={(e) => setInto(e.target.value)}
                  className={cn("flex h-11 w-full rounded-md border px-3 text-sm bg-(--color-surface) text-(--color-text-primary)",
                    "border-(--color-border) focus:border-(--color-primary) focus:outline-none focus:ring-2 focus:ring-(--color-primary)/20")}>
                  <option value="" disabled>Choose a tool group…</option>
                  {sections.map((s) => (
                    <optgroup key={s.label} label={s.label}>
                      {s.groups.map((g) => (
                        <option key={g.id} value={g.id}>{g.name} ({g.archived ? "retired" : unitCount(g.units)})</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="rounded-md bg-(--color-surface-overlay) px-3 py-2 text-small text-(--color-text-secondary)">
                {target ? (
                  <>
                    <b className="text-(--color-text-primary)">{group.name}</b>&apos;s {unitCount(group.units)}, pack list lines and ordered items move to{" "}
                    <b className="text-(--color-text-primary)">{target.name}</b> ({toolTypeLabel(target.toolType)}). They take its name and settings; a photo,
                    description or ordering details it doesn&apos;t have come from {group.name}. Then {group.name} is removed.
                  </>
                ) : (
                  <>Its tools, pack list lines and ordered items move to the group you pick, and {group.name} is removed.</>
                )}
              </div>
            </>
          )}
          {error && <p role="alert" className={errorBox}>{error}</p>}
          <DialogFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            {others.length > 0 && <Button type="button" variant="danger" disabled={!target} isLoading={pending} onClick={merge}>Merge</Button>}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Retire every tool in the group (it moves to the archive), or bring an archived group back */
export function RetireGroupAction({ group }: { group: { id: string; name: string; units: number; checkedOut: number; archived: boolean } }) {
  const router = useRouter();
  const [, start] = useTransition();
  usePageAction(GROUP_ACTIONS.retire, () => {
    if (!group.archived) {
      if (group.checkedOut > 0) {
        toast.error(`${unitCount(group.checkedOut)} ${group.checkedOut === 1 ? "is" : "are"} checked out. Check ${group.checkedOut === 1 ? "it" : "them"} in first.`);
        return;
      }
      if (!confirm(`Retire ${group.name}${group.units ? ` and its ${unitCount(group.units)}` : ""}? They leave the tools list but keep their history. You can restore the group later.`)) return;
    }
    start(async () => {
      const res = group.archived ? await restoreToolGroupAction(group.id) : await retireToolGroupAction(group.id);
      if (!res.success) { toast.error(res.error ?? "Something went wrong. Try again."); return; }
      toast.success(group.archived ? `${group.name} is back in use` : `${group.name} retired`);
      router.refresh();
    });
  });
  return null;
}
