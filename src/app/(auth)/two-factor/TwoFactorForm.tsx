"use client";

import { useState, useTransition } from "react";
import { signOut } from "next-auth/react";
import { finishSignInAction } from "@/app/actions/two-factor";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function TwoFactorForm({ next }: { next: string }) {
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      const r = await finishSignInAction(String(data.get("code") ?? ""), data.get("trust") === "on").catch(() => null);
      if (!r?.success) { setError(r?.error ?? "That didn't work. Check your connection and try again."); return; }
      // A full load, so nothing from before the code was given is reused
      window.location.assign(next);
    });
  }

  return (
    <div className="card">
      <h1 className="text-h2 text-(--color-text-primary)">Enter your code</h1>
      <p className="mb-5 mt-1 text-sm text-(--color-text-secondary)">
        {backup ? "Type one of the backup codes you saved. Each works once." : "Open your authenticator app and type the 6-digit code for FRC Manager."}
      </p>
      <form onSubmit={submit} className="space-y-4">
        <Field key={backup ? "backup" : "app"} id="code" name="code" label={backup ? "Backup code" : "Code"} required autoFocus error={error ?? undefined}
          autoComplete="one-time-code" autoCapitalize={backup ? "characters" : undefined} inputMode={backup ? "text" : "numeric"}
          maxLength={20} placeholder={backup ? "XXXX-XXXX-XXXX" : "123456"} />
        <label className="flex min-h-11 items-center gap-2.5 text-sm text-(--color-text-primary)">
          <input type="checkbox" name="trust" className="h-4 w-4" />
          Don&apos;t ask on this device for 30 days
        </label>
        <Button type="submit" className="w-full" isLoading={pending}>Continue</Button>
      </form>
      <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm">
        <button type="button" className="text-(--color-secondary) hover:underline" onClick={() => { setBackup(!backup); setError(null); }}>
          {backup ? "Use my authenticator app" : "Use a backup code"}
        </button>
        <button type="button" className="text-(--color-secondary) hover:underline" onClick={() => signOut({ callbackUrl: "/login" })}>
          Use a different account
        </button>
      </div>
      <p className="mt-5 text-small text-(--color-text-secondary)">
        Lost your phone and your backup codes, or the codes won&apos;t work? Ask a Head Mentor on your team to reset your two-factor. The only Head Mentor? Ask an FRC Manager admin.
      </p>
    </div>
  );
}
