"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { giveMoreTimeAction } from "@/app/actions/two-factor";
import { Button } from "@/components/ui/button";

/** For someone out of time to set up two-factor (Team members, Team approvals) */
export function MoreTimeButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" size="sm" isLoading={pending} onClick={() => {
      if (!confirm(`Give ${name} 5 more days?\n\nMake sure it's really them asking: check in person or by phone. If they don't turn on two-factor in that time, setting it up is all they can do again.`)) return;
      start(async () => {
        const r = await giveMoreTimeAction(userId).catch(() => ({ success: false as const, error: "That didn't work. Try again." }));
        if (!r.success) { toast.error(r.error); return; }
        toast.success(`${name} has 5 more days`);
        router.refresh();
      });
    }}>
      Give 5 more days
    </Button>
  );
}
