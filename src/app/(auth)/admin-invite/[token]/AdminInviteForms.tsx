"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { OAuthButtons, type OAuthProvider } from "@/components/auth/OAuthButtons";
import { TermsCheckbox } from "@/components/legal/TermsCheckbox";
import { FULL_NAME_HINT } from "@/lib/names";
import { acceptAdminInviteAsCurrentUserAction, acceptAdminInviteWithNewAccountAction } from "@/app/actions/admin-invite";

type Result = { success: true } | { success: false; error: string };

function useAccept() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<Result>) => {
    setError(null);
    start(async () => {
      const r = await action().catch(() => ({ success: false as const, error: "That didn't work. Check your connection and try again." }));
      if (!r.success) { setError(r.error); return; }
      // A full load: the session changed. Two-factor setup comes first, then Team approvals
      window.location.assign("/settings/admin");
    });
  };
  return { error, pending, run };
}

const ErrorBox = ({ error }: { error: string | null }) =>
  error ? <div role="alert" className="rounded-md bg-(--color-danger)/10 px-3 py-2 text-sm text-(--color-danger)">{error}</div> : null;

/** Signed out: create the account, or sign in to one with the invited address */
export function AdminSignup({ token, email, providers }: { token: string; email: string; providers: OAuthProvider[] }) {
  const { error, pending, run } = useAccept();
  const back = `/admin-invite/${token}`;
  return (
    <div className="space-y-4">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        run(() => acceptAdminInviteWithNewAccountAction(token, { name: d.get("name"), password: d.get("password"), acceptTerms: d.get("acceptTerms") === "on" }));
      }}>
        <ErrorBox error={error} />
        <Field label="First and last name" name="name" required autoComplete="name" hint={FULL_NAME_HINT} />
        <Field label="Email" name="email" type="email" value={email} readOnly hint="This invite is for this address" />
        <Field label="Password" name="password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters" />
        <TermsCheckbox />
        <Button type="submit" className="w-full" isLoading={pending}>Create account</Button>
      </form>
      <div className="space-y-2 text-center">
        <p className="text-small text-(--color-text-secondary)">Already have an account with this address, or want to use Google or Discord?</p>
        <div className="flex flex-col gap-2">
          <Link href={`/login?callbackUrl=${encodeURIComponent(back)}`}><Button variant="outline" className="w-full">Sign in</Button></Link>
          <OAuthButtons providers={providers} callbackUrl={back} />
        </div>
      </div>
    </div>
  );
}

/** Signed in with the invited address */
export function AcceptAsMe({ token, name, email, needsTerms }: { token: string; name: string; email: string; needsTerms: boolean }) {
  const { error, pending, run } = useAccept();
  const [agreed, setAgreed] = useState(false);
  return (
    <div className="space-y-3">
      <ErrorBox error={error} />
      <p className="text-body text-(--color-text-secondary) text-center break-words">Signed in as {name} ({email}).</p>
      {needsTerms && <TermsCheckbox checked={agreed} onChange={setAgreed} />}
      <Button className="w-full" isLoading={pending} disabled={needsTerms && !agreed} onClick={() => run(() => acceptAdminInviteAsCurrentUserAction(token, agreed))}>Become a super admin</Button>
    </div>
  );
}
