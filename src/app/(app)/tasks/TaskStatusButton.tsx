"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateTaskStatusAction } from "@/app/actions/tasks";
import { STATUS_CONFIG, STATUS_OPTIONS } from "@/lib/schedule-helpers";
import type { TaskStatus } from "@/generated/prisma";
import { useViewOnly } from "@/components/access/ViewOnly";
import { showProjectPrompt } from "@/components/projects/ProjectPrompt";

export function TaskStatusButton({ taskId, currentStatus }: { taskId: string; currentStatus: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const viewOnly = useViewOnly();
  const cfg = STATUS_CONFIG[currentStatus as TaskStatus];

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newStatus = e.target.value as TaskStatus;
    startTransition(async () => {
      const res = await updateTaskStatusAction(taskId, newStatus);
      // Finished a task in a project: ask how the project is going
      showProjectPrompt(res.projectPrompt);
      router.refresh();
    });
  }

  const variantClasses: Record<string, string> = {
    success: "text-(--color-success)",
    warning: "text-(--color-warning)",
    danger:  "text-(--color-danger)",
    info:    "text-(--color-info)",
    neutral: "text-(--color-text-secondary)",
  };

  if (viewOnly) return <span className={`text-sm font-medium ${variantClasses[cfg.variant]}`}>{cfg.label}</span>;
  return (
    <select
      value={currentStatus}
      onChange={handleChange}
      disabled={isPending}
      className={`text-sm font-medium bg-transparent border-none focus:outline-none cursor-pointer disabled:opacity-50 ${variantClasses[cfg.variant]}`}
    >
      {STATUS_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

