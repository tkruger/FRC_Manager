"use client";

import { useState, useTransition } from "react";
import { resetTwoFactorByEmailAction } from "@/app/actions/two-factor";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

/** Super admins: for a Head Mentor who lost their phone and backup codes */
export function ResetTwoFactor() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-h3 text-(--color-text-primary)">Reset two-factor</h2>
        <p className="mt-0.5 text-small text-(--color-text-secondary)">
          For someone who lost their phone and backup codes. Make sure it&apos;s really them first: someone who stole their password would send the same email.
          Head Mentors can reset anyone else on their team, so this is mostly for a team&apos;s only Head Mentor.
        </p>
      </div>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const email = String(new FormData(form).get("email") ?? "");
        if (!confirm(`Turn off two-factor for ${email} and sign them out everywhere?`)) return;
        start(async () => {
          const r = await resetTwoFactorByEmailAction(email);
          setMsg({ ok: r.success, text: r.success ? r.message : r.error });
          if (r.success) form.reset();
        });
      }}>
        <Field id="reset-two-factor-email" name="email" type="email" label="Their email" required maxLength={254} />
        <Button type="submit" size="sm" variant="outline" isLoading={pending}>Reset two-factor</Button>
        {msg && <p role="status" className={`text-small ${msg.ok ? "text-(--color-success)" : "text-(--color-danger)"}`}>{msg.text}</p>}
      </form>
    </section>
  );
}
