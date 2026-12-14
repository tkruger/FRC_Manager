"use client";

import { usePageAction } from "@/components/page-actions";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { NewToolForm } from "./new/NewToolForm";
import type { GroupOption, SubcategoryOption } from "./tool-helpers";

/**
 * Add tools in a window. `groups` and `subcategories` come from loadGroupOptions(). `action`:
 * opened by that page action (the header) instead of its own button.
 */
export function AddToolDialog({ groups, subcategories, defaultGroupId, action }: {
  groups: GroupOption[];
  subcategories: SubcategoryOption[];
  /** Start with this group picked */
  defaultGroupId?: string;
  action?: string;
}) {
  const [open, setOpen] = useState(false);
  usePageAction(action, () => setOpen(true));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!action && (
        <DialogTrigger asChild>
          <Button size="sm">+ Add tool</Button>
        </DialogTrigger>
      )}
      <DialogContent title="Add tool" description="Pick the kind of tool, then how many and where they live." className="sm:max-w-xl">
        {/* Drawn only while open, so each time starts fresh */}
        {open && <NewToolForm groups={groups} subcategories={subcategories} defaultGroupId={defaultGroupId} onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
