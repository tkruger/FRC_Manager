"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogClose } from "@/components/ui/dialog";
import { createPurchaseRequestAction } from "@/app/actions/procurement";
import { OrderSubmitted } from "@/app/(app)/inventory/OrderSubmitted";
import { OrderDestination, destinationButton, firstDestination, type DraftOption } from "@/app/(app)/inventory/OrderDestination";
import { useViewOnly } from "@/components/access/ViewOnly";
import { IMPORTANCE_OPTIONS } from "@/lib/orders/constants";
import { MAX_UNITS } from "@/lib/tools/folders";

interface Props {
  group: {
    id:              string;
    name:            string;
    partNumber:      string | null;
    preferredVendor: string | null;
    productUrl:      string | null;
    replacementCost: number | null;
  };
  /** Your open order drafts — the order can go on one of them (else a new draft, or its own order) */
  drafts?: DraftOption[];
}

/**
 * "Order another" on a tool group: an order item for more of these tools, filled in from the
 * group (part number, vendor, link, cost). When it arrives, each one becomes a tool in this group
 * with its own tag. Like inventory's Order button, it goes on one of your drafts or is sent now.
 * Hidden for view-only accounts.
 */
export function OrderAnotherButton({ group, drafts = [] }: Props) {
  const viewOnly = useViewOnly();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Remount the form on each open so a finished order doesn't stay on screen
  const [formKey, setFormKey] = useState(0);

  function close() {
    setOpen(false);
    router.refresh();
  }

  if (viewOnly) return null;
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => { setFormKey((k) => k + 1); setOpen(true); }}>
        <ShoppingCart className="h-4 w-4" aria-hidden /> Order another
      </Button>
      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent title={`Order another: ${group.name}`} className="sm:max-w-lg">
          <OrderForm key={formKey} group={group} drafts={drafts} onDone={close} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function OrderForm({ group, drafts, onDone }: Props & { drafts: DraftOption[]; onDone: () => void }) {
  const [state, action, isPending] = useActionState(createPurchaseRequestAction, null);
  const [dest, setDest] = useState(() => firstDestination(drafts));
  const [name, setName] = useState(group.name);
  const id = (field: string) => `order-another-${group.id}-${field}`;

  if (state?.success) return <OrderSubmitted state={state} itemName={name.trim() || group.name} onDone={onDone} />;

  return (
    <form action={action} className="space-y-4">
      <p className="text-small text-(--color-text-secondary)">
        Goes through approval like any order. When it arrives, each one becomes a tool in <b>{group.name}</b> with its own tag.
        {!group.productUrl && !group.partNumber && " Add a link or part number so the Buyer knows exactly what to get."}
      </p>

      {state && !state.success && (
        <div role="alert" className="text-sm text-(--color-danger) bg-(--color-danger)/10 rounded px-3 py-2">{state.error}</div>
      )}

      <input type="hidden" name="title" value={`Order: ${name.trim() || group.name}`} />
      <input type="hidden" name="lineItem_0_toolGroupId" value={group.id} />

      <Field id={id("name")} label="Item name" name="lineItem_0_name" required maxLength={200}
        value={name} onChange={(e) => setName(e.target.value)} hint="What the Buyer orders — the tools still join this group." />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={id("quantity")} label="How many" name="lineItem_0_quantity" type="number" inputMode="numeric"
          min="1" max={MAX_UNITS} step="1" defaultValue={1} required />
        <Field id={id("cost")} label="Unit cost ($)" name="lineItem_0_unitCost" type="number" inputMode="decimal"
          min="0" step="0.01" placeholder="Optional" defaultValue={group.replacementCost ?? undefined} />
        <Field id={id("vendor")} label="Vendor" name="lineItem_0_vendorName" maxLength={120}
          placeholder="Optional, e.g. Home Depot" defaultValue={group.preferredVendor ?? undefined} />
        <Field id={id("part")} label="Part number" name="lineItem_0_partNumber" maxLength={120}
          placeholder="Optional" defaultValue={group.partNumber ?? undefined} />
      </div>

      <Field id={id("link")} label="Product link" name="lineItem_0_vendorProductUrl" type="url" maxLength={2000}
        placeholder="https://… (optional)" defaultValue={group.productUrl ?? undefined} />
      <Select id={id("priority")} label="Priority" name="priority" options={[...IMPORTANCE_OPTIONS]} defaultValue="ROUTINE" />
      <Textarea id={id("why")} label="Why is it needed?" name="justification" rows={2} maxLength={2000}
        placeholder="Optional — helps whoever approves it, e.g. the old one broke" />
      <OrderDestination drafts={drafts} value={dest} onChange={setDest} />

      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" isLoading={isPending}>{destinationButton(dest)}</Button>
        <DialogClose asChild>
          <Button type="button" variant="outline">Cancel</Button>
        </DialogClose>
      </div>
    </form>
  );
}
