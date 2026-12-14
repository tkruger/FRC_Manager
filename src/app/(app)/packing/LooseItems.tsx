"use client";

import { AddToContainerButton } from "@/components/packing/AddToContainer";
import { PackLineList } from "@/components/packing/PackLineList";
import type { MoveTarget, PackLineView, PartBoxItem, PickerData } from "@/components/packing/types";

/**
 * The loose items: pack list lines that go in no container (the battery cart, bumpers, the pit
 * banner). Tool managers add, edit, reorder, move and remove them (with the same picker and list
 * the container pages use); everyone else sees the list.
 */
export function LooseItems({ lines, canEdit, picker, moveTargets, partBoxItems }: {
  /** Lines with no place, in order (loadPackLines(…, [null])) */
  lines: PackLineView[];
  canEdit: boolean;
  /** For the "Add a loose item" picker (loadPickerData); only needed by editors */
  picker: PickerData | null;
  /** Where a line can move to (loadMoveTargets) */
  moveTargets: MoveTarget[];
  /** What part boxes' sub-categories usually hold (loadPartBoxItems) */
  partBoxItems: Record<string, PartBoxItem[]>;
}) {
  return (
    <div className="space-y-3">
      {lines.length === 0 ? (
        <div className="card text-center py-6 text-body text-(--color-text-secondary)">
          Nothing loose yet.{canEdit ? " Add things that travel on their own, like the battery cart or bumpers." : ""}
        </div>
      ) : (
        <div className="card py-0 px-4">
          <PackLineList lines={lines} canEdit={canEdit} moveTargets={moveTargets}
            subcategories={picker?.subcategories ?? []} partBoxItems={partBoxItems} />
        </div>
      )}
      {canEdit && picker && <AddToContainerButton target={null} data={picker} />}
    </div>
  );
}
