import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { loadSetup, type SetupStep } from "@/lib/getting-started";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { TakeTourLink } from "@/components/tour/TakeTourLink";
import { ShowOnHome } from "./SetupBanner";

export const metadata = { title: "Getting started — FRC Manager" };

const LINK = "text-(--color-secondary) hover:underline";

/** Head Mentors of a new team: what to set up, in the order that works */
export default async function GettingStartedPage() {
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  // Everyone else starts with the guide
  if (!session.user.roles.includes("HEAD_MENTOR")) redirect("/help#getting-started");
  const setup = await loadSetup(session.user.teamId, session.user.id);
  const { steps, extras, next, doneCount } = setup;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <PageHeader
        title="Getting started"
        subtitle="Setting up your team, in the order that works best. Steps tick themselves off as you do them, and you can come back any time."
      />

      <section className="space-y-3" aria-label="Setup steps">
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-(--color-border)" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label="Setup steps done">
            <div className="h-full rounded-full bg-(--color-success)" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <p className="shrink-0 text-small text-(--color-text-secondary)">{doneCount} of {steps.length} done</p>
        </div>
        {!next && (
          <div className="card border-l-4 border-l-(--color-success)">
            <p className="text-sm font-medium text-(--color-text-primary)">Your team is set up.</p>
            <p className="text-small text-(--color-text-secondary) mt-1">The optional extras below are worth a look when you have time.</p>
          </div>
        )}
        <ol className="space-y-3">
          {steps.map((s, i) => <Step key={s.id} step={s} n={i + 1} current={s === next} blocked={!!s.needsSeason && !setup.hasSeason && !s.done} />)}
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-h2 text-(--color-text-primary)">Optional extras</h2>
        <ul className="card divide-y divide-(--color-border) p-0">
          {extras.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-sm font-medium text-(--color-text-primary)">{s.title}</p>
                <p className="text-small text-(--color-text-secondary)">{s.why} {s.how}</p>
              </div>
              {s.done
                ? <span className="inline-flex items-center gap-1 text-small font-medium text-(--color-success)"><Check className="h-4 w-4" aria-hidden /> Done</span>
                : <Link href={s.href} className={cn("text-sm font-medium", LINK)}>{s.action} →</Link>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="text-h3 text-(--color-text-primary)">Once you&apos;re running</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-(--color-text-primary)">
          <li><b>Approve people who ask to join</b> in <Link href="/settings/members" className={LINK}>Team members</Link>. You&apos;ll get a notification.</li>
          <li><b>Orders</b>: anyone can ask for something, an approver says yes, and the Buyer places it. Change who approves what in <Link href="/settings/workflows" className={LINK}>Purchase workflow</Link>.</li>
          <li><b>Adults at meetings</b>: clear parents and mentors to volunteer, and they sign up under <Link href="/volunteers" className={LINK}>Volunteers</Link>.</li>
          <li><b>Stand-ups</b>: turn on <b>Scrum</b> on the <Link href="/tasks" className={LINK}>Tasks</Link> page to go through each person&apos;s tasks.</li>
          <li><b>Next year</b>: add a new season ahead of time. It takes over on its start date, and this one stays to look back on.</li>
        </ul>
        <p className="text-small text-(--color-text-secondary)">
          <TakeTourLink /> for a look around the app, or read the <Link href="/help" className={LINK}>guide</Link>. New to robotics competitions?
          Start with <Link href="/help/frc-basics" className={LINK}>FRC basics</Link>.
        </p>
      </section>

      {setup.hidden && next && <ShowOnHome />}
    </div>
  );
}

function Step({ step: s, n, current, blocked }: { step: SetupStep; n: number; current: boolean; blocked: boolean }) {
  return (
    <li className={cn("card flex gap-4", current && "border-(--color-secondary)")} aria-current={current ? "step" : undefined}>
      <span aria-hidden className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
        s.done ? "bg-(--color-success)/20 text-(--color-success)" : current ? "bg-(--color-secondary)/20 text-(--color-text-primary)" : "bg-(--color-surface-overlay) text-(--color-text-secondary)")}>
        {s.done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-h3 text-(--color-text-primary)">
          {s.title}{s.done && <span className="ml-2 text-small font-medium text-(--color-success)">Done</span>}
        </h2>
        {!s.done && (
          <>
            <p className="text-sm text-(--color-text-primary)">{s.why}</p>
            <p className="text-small text-(--color-text-secondary)">{s.how}</p>
            <div className="pt-2">
              {blocked
                ? <p className="text-small text-(--color-text-secondary)">Set up your season first.</p>
                : <Link href={s.href}><Button size="sm" variant={current ? undefined : "outline"}>{s.action}</Button></Link>}
            </div>
          </>
        )}
      </div>
    </li>
  );
}
