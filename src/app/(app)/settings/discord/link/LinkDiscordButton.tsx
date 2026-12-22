"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { linkDiscordAccountAction } from "@/app/actions/discord-settings";
import { Button } from "@/components/ui/button";

/** "Yes, that's me": connects the Discord account that ran /link */
export function LinkDiscordButton({ token, username }: { token: string; username: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ success: true } | { success: false; error: string } | null>(null);

  if (result?.success) {
    return (
      <div className="space-y-4" role="status">
        <p className="text-body text-(--color-text-primary)">✅ @{username} is linked. Head back to Discord and run <code>/help</code> to see the commands.</p>
        <Link href="/dashboard"><Button>Go to dashboard</Button></Link>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-2">
        <Button isLoading={pending} onClick={() => start(async () => setResult(await linkDiscordAccountAction(token)))}>Yes, that&apos;s me — link it</Button>
        <Link href="/dashboard"><Button variant="outline">Cancel</Button></Link>
      </div>
      {result && !result.success && <p role="alert" className="text-sm text-(--color-danger)">{result.error}</p>}
    </div>
  );
}
