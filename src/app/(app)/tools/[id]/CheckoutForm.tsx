"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkoutToolAction } from "@/app/actions/tools";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { useViewOnly } from "@/components/access/ViewOnly";

export function CheckoutForm({ toolId, onDone }: { toolId: string; onDone?: () => void }) {
  const viewOnly = useViewOnly();
  const router = useRouter();
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const result = await checkoutToolAction(toolId, fd);
      if (result.success) { onDone?.(); router.refresh(); }
      else setError(result.error ?? "Failed.");
    });
  }

  // Default return = 7 days from now
  const [defaultReturn] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]);

  if (viewOnly) return null;
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <div role="alert" className="text-sm text-(--color-danger) bg-(--color-danger)/10 rounded px-3 py-2">{error}</div>}
      <Field id={`${id}-return`} label="Expected return" name="expectedReturn" type="date" defaultValue={defaultReturn} required />
      <Field id={`${id}-use`} label="Intended use" name="intendedUse" placeholder="What will you use it for?" />
      <Button type="submit" isLoading={isPending}>Check out</Button>
    </form>
  );
}
