"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

const LATER_COOKIE = "frc-2fa-later";
const LINK = "font-medium text-(--color-primary) underline-offset-2 hover:underline";

/** The strip under the top nav for someone without two-factor who must (`due`) or should have it */
export function TwoFactorBanner({ due }: { due: { date: string; days: number } | null }) {
  const [later, setLater] = useState(false);

  if (later) return null;

  const urgent = !!due && due.days <= 7;
  return (
    <div role="status" className={`no-print flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-(--color-border) px-4 py-2 text-center text-small text-(--color-text-primary) ${urgent ? "bg-(--color-danger)/15" : "bg-(--color-warning)/15"}`}>
      <span>
        <ShieldAlert className="mr-1.5 inline h-4 w-4 align-text-bottom" aria-hidden />
        {due
          ? due.days > 0
            ? <><b>Set up two-factor by {due.date}</b> ({due.days} day{due.days === 1 ? "" : "s"} left). After that you can&apos;t use the app without it. It protects students&apos; information.</>
            : <><b>Two-factor is overdue.</b> Set it up now to protect students&apos; information.</>
          : <><b>Please turn on two-factor.</b> You can see everyone on the team, so your account needs extra protection.</>}
      </span>
      <span className="flex flex-wrap items-center justify-center gap-x-4">
        <Link href="/settings/profile#two-factor" className={LINK}>Set it up</Link>
        <Link href="/two-factor-guide" className={LINK}>Show me how</Link>
        {!due && (
          <button type="button" className="text-(--color-text-secondary) hover:underline" onClick={() => {
            document.cookie = `${LATER_COOKIE}=1; path=/; max-age=${7 * 86_400}; samesite=lax`;
            setLater(true);
          }}>Remind me next week</button>
        )}
      </span>
    </div>
  );
}
