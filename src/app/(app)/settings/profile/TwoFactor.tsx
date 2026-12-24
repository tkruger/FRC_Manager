"use client";

import { useState, useTransition } from "react";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { disableTwoFactorAction, enableTwoFactorAction, replaceBackupCodesAction, startTwoFactorAction } from "@/app/actions/two-factor";

type Step =
  | { at: "idle" }
  | { at: "password" }
  | { at: "scan"; uri: string; key: string }
  | { at: "codes"; codes: string[] }
  | { at: "off" }
  | { at: "replace" };

const FAILED = { success: false as const, error: "That didn't work. Check your connection and try again." };

/** Profile: a code from an authenticator app when signing in. `onDone`: on the setup page, once it's on. */
export function TwoFactor({ on, backupLeft, hasPassword, onDone }: { on: boolean; backupLeft: number; hasPassword: boolean; onDone?: () => void }) {
  const [step, setStep] = useState<Step>({ at: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = (s: Step) => { setError(null); setStep(s); };

  function begin(password: string) {
    start(async () => {
      const r = await startTwoFactorAction(password).catch(() => FAILED);
      if (r.success) go({ at: "scan", uri: r.uri, key: r.key }); else setError(r.error);
    });
  }

  function submitCode(code: string) {
    start(async () => {
      if (step.at === "off") {
        const r = await disableTwoFactorAction(code).catch(() => FAILED);
        if (!r.success) { setError(r.error); return; }
        go({ at: "idle" });
        toast.success("Two-factor is off");
        return;
      }
      const r = await (step.at === "scan" ? enableTwoFactorAction : replaceBackupCodesAction)(code).catch(() => FAILED);
      if (r.success) go({ at: "codes", codes: r.codes }); else setError(r.error);
    });
  }

  const codeForm = (label: string, button: string) => (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submitCode(String(new FormData(e.currentTarget).get("code") ?? "")); }}>
      <Field id="two-factor-code" name="code" label={label} required autoComplete="one-time-code" inputMode={step.at === "scan" ? "numeric" : "text"} maxLength={20} error={error ?? undefined} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" isLoading={pending}>{button}</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => go({ at: "idle" })}>Cancel</Button>
      </div>
    </form>
  );

  return (
    <section id="two-factor" className="card scroll-mt-24 space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-h3 text-(--color-text-primary)">Two-factor authentication</h2>
          <Badge variant={on ? "success" : "neutral"}>{on ? "On" : "Off"}</Badge>
        </div>
        <p className="mt-0.5 text-small text-(--color-text-secondary)">
          A code from your phone when you sign in, so a stolen password isn&apos;t enough. It&apos;s asked for with Google and Discord sign-in too.{" "}
          <a href="/two-factor-guide" target="_blank" rel="noopener noreferrer" className="font-medium text-(--color-secondary) hover:underline">Show me how</a>
        </p>
      </div>

      {step.at === "idle" && !on && (
        <Button size="sm" isLoading={pending} onClick={() => (hasPassword ? go({ at: "password" }) : begin(""))}>Turn on</Button>
      )}
      {step.at === "idle" && !on && error && <p className="text-small text-(--color-danger)" role="alert">{error}</p>}

      {step.at === "idle" && on && onDone && <Button size="sm" onClick={onDone}>Continue</Button>}
      {step.at === "idle" && on && !onDone && (
        <>
          <p className={`text-sm ${backupLeft < 3 ? "text-(--color-warning)" : "text-(--color-text-primary)"}`}>
            {backupLeft} backup code{backupLeft === 1 ? "" : "s"} left{backupLeft < 3 ? ". Get new ones so you can't be locked out." : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => go({ at: "replace" })}>New backup codes</Button>
            <Button size="sm" variant="outline" onClick={() => go({ at: "off" })}>Turn off</Button>
          </div>
          <p className="text-small text-(--color-text-secondary)">New phone? Turn it off, then on again with the new one.</p>
        </>
      )}

      {step.at === "password" && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); begin(String(new FormData(e.currentTarget).get("password") ?? "")); }}>
          <Field id="two-factor-password" name="password" type="password" label="Your password" required autoComplete="current-password" maxLength={200} error={error ?? undefined} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" isLoading={pending}>Continue</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => go({ at: "idle" })}>Cancel</Button>
          </div>
        </form>
      )}

      {step.at === "scan" && (
        <div className="space-y-4">
          <p className="text-sm text-(--color-text-primary)">
            <b>1.</b> In an authenticator app (Google Authenticator, Microsoft Authenticator, Apple Passwords, 1Password…), add an account and scan this.
          </p>
          {/* Always dark on white: scanners need it */}
          <div className="w-fit rounded-md bg-white p-3"><QRCode value={step.uri} size={176} title="QR code for your authenticator app" /></div>
          <p className="text-small text-(--color-text-secondary)">
            On this phone? <a href={step.uri} className="font-medium text-(--color-secondary) hover:underline">Open it in your authenticator app</a>, or type this key into it:
            <code className="mt-1 block break-words text-sm text-(--color-text-primary)">{step.key}</code>
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => {
            navigator.clipboard.writeText(step.key.replaceAll(" ", ""))
              .then(() => toast.success("Key copied"), () => toast.error("Couldn't copy. Select it instead."));
          }}>Copy key</Button>
          <p className="text-sm text-(--color-text-primary)"><b>2.</b> Type the 6-digit code it shows.</p>
          {codeForm("Code", "Turn on")}
        </div>
      )}

      {step.at === "codes" && (
        <div className="space-y-3">
          <p className="text-sm text-(--color-text-primary)">
            <b>Save these backup codes now.</b> If you lose your phone, each one signs you in once. They won&apos;t be shown again. Keep them somewhere other than your phone.
          </p>
          <ul className="grid w-fit grid-cols-1 gap-x-8 gap-y-1 rounded-md bg-(--color-surface-overlay) px-4 py-3 font-mono text-sm text-(--color-text-primary) sm:grid-cols-2">
            {step.codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => {
              navigator.clipboard.writeText(`FRC Manager backup codes\n${step.codes.join("\n")}`)
                .then(() => toast.success("Copied"), () => toast.error("Couldn't copy. Select them instead."));
            }}>Copy</Button>
            <Button size="sm" onClick={() => (onDone ? onDone() : go({ at: "idle" }))}>I&apos;ve saved them</Button>
          </div>
        </div>
      )}

      {step.at === "off" && codeForm("Code from your app, or a backup code", "Turn off")}
      {step.at === "replace" && (
        <>
          <p className="text-small text-(--color-text-secondary)">Your old backup codes stop working.</p>
          {codeForm("Code from your app, or a backup code", "Get new codes")}
        </>
      )}
    </section>
  );
}
