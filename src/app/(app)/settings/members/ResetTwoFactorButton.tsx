"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { resetMemberTwoFactorAction } from "@/app/actions/two-factor";
import { Button } from "@/components/ui/button";

/** For a member who lost their phone and backup codes */
export function ResetTwoFactorButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => {
      if (!confirm(`Reset two-factor for ${name}?\n\nOnly do this if you're sure it's really them asking: check in person or by phone. It turns two-factor off and signs them out everywhere. They can turn it on again in their Profile.`)) return;
      start(async () => {
        const res = await resetMemberTwoFactorAction(userId);
        if (!res.success) { toast.error(res.error); return; }
        toast.success(`Two-factor reset for ${name}`);
        router.refresh();
      });
    }}>
      {pending ? "Resetting…" : "Reset two-factor"}
    </Button>
  );
}
