"use client";

import { signOut } from "next-auth/react";
import { TwoFactor } from "@/app/(app)/settings/profile/TwoFactor";
import { Toaster } from "@/components/ui/toast";

export function SetupRequired({ next, email, superAdmin, must, on, backupLeft, hasPassword }: {
  next: string; email: string; superAdmin: boolean; must: boolean; on: boolean; backupLeft: number; hasPassword: boolean;
}) {
  // A full load, so nothing from before it was on is reused
  const go = () => window.location.assign(next);
  return (
    <div className="space-y-4">
      {must && (
        <div className="card space-y-2 border-l-4 border-l-(--color-warning)">
          <h1 className="text-h2 text-(--color-text-primary)">Set up two-factor to continue</h1>
          <p className="text-sm text-(--color-text-primary)">
            {superAdmin
              ? "Super admins can reach every team, so they need two-factor before using the app."
              : "Mentors need two-factor to protect students' information, and the time to set it up has run out."}{" "}
            It takes about 3 minutes. Nothing on your account was lost.
          </p>
          <p className="text-sm"><a href="/two-factor-guide" target="_blank" rel="noopener noreferrer" className="font-medium text-(--color-secondary) hover:underline">Show me how, step by step</a></p>
        </div>
      )}
      <TwoFactor on={on} backupLeft={backupLeft} hasPassword={hasPassword} onDone={go} />
      <div className="flex flex-wrap justify-between gap-3 text-sm">
        <span className="break-all text-(--color-text-secondary)">Signed in as {email}</span>
        <button type="button" className="text-(--color-secondary) hover:underline" onClick={() => signOut({ callbackUrl: "/login" })}>Use a different account</button>
      </div>
      {must && !superAdmin && (
        <p className="text-small text-(--color-text-secondary)">
          Don&apos;t have your phone? Another Head Mentor on your team, or an FRC Manager admin, can give you 5 more days.
        </p>
      )}
      <Toaster />
    </div>
  );
}
