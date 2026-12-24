import Link from "next/link";
import { auth, oauthProviders } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { findAdminInvite } from "@/lib/admin-invites";
import { AcceptAsMe, AdminSignup } from "./AdminInviteForms";

export const metadata = { title: "Super admin invite — FRC Manager", referrer: "no-referrer" as const };

/** Where a super admin invite lands: an account that isn't on any team. Works signed out. */
export default async function AdminInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findAdminInvite(token);
  if (!invite) {
    return (
      <div className="card text-center space-y-4">
        <h1 className="text-h2 text-(--color-text-primary)">Invite not available</h1>
        <p className="text-body text-(--color-text-secondary)">This invite was already used, cancelled, or has expired. If you&apos;ve accepted it, sign in. Otherwise ask for a new one.</p>
        <Link href="/login"><Button variant="outline" className="w-full">Go to sign in</Button></Link>
      </div>
    );
  }

  const id = (await auth())?.user?.id;
  const me = id ? await prisma.user.findUnique({ where: { id }, select: { name: true, email: true, termsAcceptedAt: true } }) : null;
  return (
    <div className="card space-y-5">
      <div className="text-center space-y-1">
        <p className="text-small text-(--color-text-secondary)">{invite.invitedBy.name} invited you to be a</p>
        <h1 className="text-h2 text-(--color-text-primary)">Super admin</h1>
        <p className="text-small text-(--color-text-secondary)">
          You&apos;ll approve new teams and see how much teams use FRC Manager. You won&apos;t be on a team or see any team&apos;s data.
          Next you&apos;ll set up two-factor, so have your phone ready.
        </p>
      </div>
      {!me ? (
        <AdminSignup token={token} email={invite.email} providers={oauthProviders()} />
      ) : me.email.toLowerCase() === invite.email ? (
        <AcceptAsMe token={token} name={me.name} email={me.email} needsTerms={!me.termsAcceptedAt} />
      ) : (
        <div className="space-y-3 text-center">
          <p className="text-body text-(--color-text-secondary) break-words">You&apos;re signed in as {me.email}, but this invite is for {invite.email}. Sign out, then open it again.</p>
          <Link href="/dashboard"><Button variant="outline" className="w-full">Back to FRC Manager</Button></Link>
        </div>
      )}
    </div>
  );
}
