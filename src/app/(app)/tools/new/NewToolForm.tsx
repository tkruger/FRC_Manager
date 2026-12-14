"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createToolAction } from "@/app/actions/tools";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ToolImageCapture } from "@/components/ui/ToolImageCapture";
import { unitCount } from "@/lib/tools/folders";
import { ToolGroupPicker } from "../ToolGroupPicker";
import { UnitFields } from "../[id]/UnitFields";
import type { GroupOption, SubcategoryOption } from "../tool-helpers";

/**
 * Add tools: pick their tool group (or set up a new one), then what each tool has of its own.
 * On success it goes to the group's page.
 */
export function NewToolForm({ groups, subcategories, defaultGroupId, onClose }: {
  groups: GroupOption[];
  subcategories: SubcategoryOption[];
  /** Start with this group picked (/tools/new?group=…) */
  defaultGroupId?: string;
  /** In a dialog: close it (instead of going back) */
  onClose?: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(createToolAction, null);
  const [choice, setChoice] = useState<string | null>(() =>
    defaultGroupId && groups.some((g) => g.id === defaultGroupId) ? defaultGroupId : groups.length === 0 ? "new" : null);
  const [missingGroup, setMissingGroup] = useState(false);

  // Once per save (the dialog's onClose is a new function each time it draws)
  const handled = useRef(state);
  useEffect(() => {
    if (handled.current === state || !state?.success || !state.groupId) return;
    handled.current = state;
    toast.success(`Added ${unitCount(state.created ?? 1)}`);
    onClose?.();
    router.push(`/tools/groups/${state.groupId}`);
  }, [state, router, onClose]);

  // Sent by hand so a failed save keeps what was typed
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!choice) { setMissingGroup(true); return; }
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <ToolGroupPicker groups={groups} subcategories={subcategories} defaultGroupId={defaultGroupId} invalid={missingGroup}
        onChange={(c) => { setChoice(c); if (c) setMissingGroup(false); }} />

      <section className="space-y-4 border-t border-(--color-border) pt-5" aria-labelledby="new-tool-units">
        <div>
          <h3 id="new-tool-units" className="text-sm font-semibold text-(--color-text-primary)">The tools</h3>
          <p className="text-small text-(--color-text-secondary)">What each one has of its own. Add several at once if they&apos;re the same.</p>
        </div>
        <UnitFields adding />
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-(--color-text-primary)">Photo <span className="font-normal text-(--color-text-secondary)">(optional)</span></p>
          <ToolImageCapture name="imageUrl" />
          <p className="text-small text-(--color-text-secondary)">A group without a photo uses this one for all its tools.</p>
        </div>
      </section>

      {state && !state.success && (
        <p role="alert" className="rounded-md border border-(--color-danger)/20 bg-(--color-danger)/10 px-4 py-3 text-sm text-(--color-danger)">{state.error}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isLoading={pending}>Add tools</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => onClose ? onClose() : router.back()}>Cancel</Button>
      </div>
    </form>
  );
}
