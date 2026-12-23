"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { confirmItsMeAction } from "@/app/actions/two-factor";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { isIos, isStandalone } from "@/lib/push-client";

const never = () => () => {};

function download() {
  const a = document.createElement("a");
  a.href = "/api/admin/team-export";
  a.download = "";
  a.click();
}

/** `twoFactor`: they have it on, so ask for a fresh code first (the download checks it too) */
export function DownloadTeamData({ twoFactor }: { twoFactor: boolean }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The iPhone home-screen app can't save files
  const cant = useSyncExternalStore(never, () => isIos() && isStandalone(), () => false);
  if (cant) return <p className="text-sm text-(--color-text-primary)">The iPhone app can&apos;t save files. Open FRC Manager on a computer to download.</p>;
  if (!asking) return <Button onClick={() => (twoFactor ? setAsking(true) : download())}>Download everything (.zip)</Button>;
  return (
    <form className="max-w-sm space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const code = String(new FormData(e.currentTarget).get("code") ?? "");
      setError(null);
      start(async () => {
        const r = await confirmItsMeAction(code).catch(() => null);
        if (!r?.success) { setError(r?.error ?? "That didn't work. Check your connection and try again."); return; }
        setAsking(false);
        download();
      });
    }}>
      <Field id="export-code" name="code" label="Code from your authenticator app" required autoFocus autoComplete="one-time-code" maxLength={20}
        error={error ?? undefined} hint="Or a backup code. This checks it's you before the file is made." />
      <div className="flex gap-2">
        <Button type="submit" isLoading={pending}>Download</Button>
        <Button type="button" variant="outline" onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </form>
  );
}
