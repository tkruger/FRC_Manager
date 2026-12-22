"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { setSetupHiddenAction } from "@/app/actions/tour";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

/** On Home, for the Head Mentors of a new team: how setting up is going and what's next. Dismissed for good
 *  (on every device); /getting-started can bring it back. */
export function SetupBanner({ done, total, next, why }: { done: number; total: number; next: string; why: string }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;

  function dismiss() {
    setGone(true);
    setSetupHiddenAction(true)
      .then(() => toast.success("Hidden. Getting started is still in the guide."))
      .catch(() => { setGone(false); toast.error("Couldn't hide it. Try again."); });
  }

  return (
    <section aria-label="Getting started" className="card relative border-l-4 border-l-(--color-secondary) pr-14">
      <button type="button" onClick={dismiss} aria-label="Dismiss getting started" title="Dismiss"
        className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-surface-overlay) hover:text-(--color-text-primary)">
        <X className="h-4 w-4" aria-hidden />
      </button>
      <p className="text-small text-(--color-text-secondary)">
        {done === 0 ? "Welcome! Let's get your team set up" : `Getting started: ${done} of ${total} done`}
      </p>
      <h2 className="mt-1 text-h3 text-(--color-text-primary)">{done === 0 ? "First" : "Next"}: {next}</h2>
      <p className="mt-1 text-small text-(--color-text-secondary)">{why}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Link href="/getting-started"><Button size="sm">{done === 0 ? "Get started" : "Continue setting up"}</Button></Link>
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-(--color-border)" aria-hidden>
          <div className="h-full rounded-full bg-(--color-success)" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      </div>
    </section>
  );
}

/** Bring the banner back */
export function ShowOnHome() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <p className="text-small text-(--color-text-secondary)">
      You hid the reminder on Home.{" "}
      <button type="button" disabled={pending} className="font-medium text-(--color-secondary) hover:underline"
        onClick={() => start(async () => { await setSetupHiddenAction(false); toast.success("It's back on Home."); router.refresh(); })}>
        Show it again
      </button>
    </p>
  );
}
