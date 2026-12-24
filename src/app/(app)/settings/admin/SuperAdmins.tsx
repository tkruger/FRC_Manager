"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cancelSuperAdminInviteAction, grantSuperAdminAction, inviteSuperAdminAction, revokeSuperAdminAction } from "@/app/actions/admin";

interface Admin { id: string; name: string; email: string; teamNumber: number | null }
interface Invite { id: string; email: string; emailSent: boolean; until: string }
type Result = { success: true; message?: string } | { success: false; error: string };

/** Who can approve teams. Super admins add each other by email; one always remains. */
export function SuperAdmins({ admins, invites, currentUserId }: { admins: Admin[]; invites: Invite[]; currentUserId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pending, start] = useTransition();
  /** An invite that couldn't be emailed: its link, shown once */
  const [link, setLink] = useState<string | null>(null);

  function run(action: () => Promise<Result>, after?: () => void) {
    start(async () => {
      const res = await action();
      if (!res.success) { toast.error(res.error); return; }
      toast.success(res.message ?? "Saved");
      after?.();
      router.refresh();
    });
  }

  /** Someone with an account becomes one straight away; anyone else is offered an invite */
  function add() {
    setLink(null);
    start(async () => {
      const address = email.trim();
      const res = await grantSuperAdminAction(address);
      if (res.success) toast.success(res.message ?? "Saved");
      else if (!("canInvite" in res)) { toast.error(res.error); return; }
      else {
        if (!confirm(`Nobody uses ${address} on FRC Manager yet. Invite them as a super admin without a team? Check the address: whoever opens the link gets the access.`)) return;
        const invited = await inviteSuperAdminAction(address);
        if (!invited.success) { toast.error(invited.error); return; }
        toast.success(invited.message);
        setLink(invited.url ?? null);
      }
      setEmail("");
      router.refresh();
    });
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-h2 text-(--color-text-primary)">Super admins</h2>
        <p className="text-small text-(--color-text-secondary) mt-1">
          Super admins approve new teams and get notified when one registers. It&apos;s separate from team roles, and they don&apos;t have to be on a team:
          someone without one can approve teams and see statistics, but no team&apos;s data.
        </p>
      </div>

      <div className="card divide-y divide-(--color-border) p-0">
        {admins.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div className="min-w-0">
              <p className="text-sm text-(--color-text-primary)">
                {a.name}{a.id === currentUserId && <span className="ml-2 text-xs text-(--color-text-secondary)">(you)</span>}
              </p>
              <p className="text-small text-(--color-text-secondary) break-all">
                {a.email} · {a.teamNumber ? `Team ${a.teamNumber}` : "No team"}
              </p>
            </div>
            {admins.length > 1 && (
              <Button
                type="button"
                variant="dangerOutline"
                size="sm"
                disabled={pending}
                onClick={() => { if (confirm(`Remove ${a.name} as a super admin?`)) run(() => revokeSuperAdminAction(a.id)); }}
              >
                Remove
              </Button>
            )}
          </div>
        ))}
        {invites.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div className="min-w-0">
              <p className="text-sm text-(--color-text-primary) break-all">{i.email}</p>
              <p className="text-small text-(--color-text-secondary)">Invited, no team · {i.emailSent ? "Emailed" : "Not emailed"} · Works until {i.until}</p>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => cancelSuperAdminInviteAction(i.id), () => setLink(null))}>Cancel invite</Button>
          </div>
        ))}
      </div>

      {link && (
        <div className="card space-y-2">
          <p className="text-sm text-(--color-text-primary)">The invite couldn&apos;t be emailed. Copy this link and send it to them privately. It won&apos;t be shown again.</p>
          <code className="block break-all text-xs text-(--color-text-secondary)">{link}</code>
          <Button type="button" size="sm" variant="outline" onClick={() => {
            navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy. Select it instead."));
          }}>Copy link</Button>
        </div>
      )}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => { e.preventDefault(); if (email.trim()) add(); }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          aria-label="Email address of the new super admin"
          className="h-11 min-w-0 flex-1 rounded-md border border-(--color-border) bg-(--color-surface) px-3 text-sm text-(--color-text-primary) focus:border-(--color-primary) focus:outline-none"
        />
        <Button type="submit" isLoading={pending}>Add super admin</Button>
      </form>
    </section>
  );
}
