"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { restoreToolAction, retireToolAction } from "@/app/actions/tools";

/**
 * Retire one tool (lost, broken, sold — it keeps its history) or put a retired one back in use.
 * Editors only.
 */
export function RetireToolButton({ toolId, label, retired, checkedOut = false, onDone, size = "sm" }: {
  toolId: string;
  /** "Cordless drill TOOL-0003" */
  label: string;
  retired: boolean;
  /** Retiring waits until it's checked in */
  checkedOut?: boolean;
  onDone?: () => void;
  size?: "xs" | "sm";
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function run() {
    if (!retired && !confirm(`Retire ${label}? It leaves the tools list but keeps its history. You can restore it from its tool group's page.`)) return;
    start(async () => {
      const res = retired ? await restoreToolAction(toolId) : await retireToolAction(toolId);
      if (!res.success) { toast.error("Something went wrong. Try again."); return; }
      toast.success(retired ? `${label} is back in use` : `${label} retired`);
      onDone?.();
      router.refresh();
    });
  }

  return (
    <Button type="button" size={size} variant={retired ? "outline" : "dangerOutline"} isLoading={pending}
      disabled={!retired && checkedOut} title={!retired && checkedOut ? "Check it in first" : undefined} onClick={run}>
      {retired ? "Restore" : "Retire tool"}
    </Button>
  );
}
