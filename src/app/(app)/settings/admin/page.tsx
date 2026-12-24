import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/PageHeader";
import { formatDate } from "@/lib/utils";
import { TeamReviewButtons } from "./TeamReviewButtons";
import { TeamRequestEmailButton } from "./TeamRequestEmailButton";
import { TeamRequestEmailSettings } from "./TeamRequestEmailSettings";
import { DEFAULT_TEAM_REQUEST_EMAIL, TEAM_REQUEST_PLACEHOLDERS, getTeamRequestEmailSettings } from "@/lib/notify/team-request-email";
import { SuperAdmins } from "./SuperAdmins";
import { pendingAdminInvites } from "@/lib/admin-invites";
import { ResetTwoFactor } from "./ResetTwoFactor";
import { MoreTimeButton } from "@/components/security/MoreTimeButton";

/** Platform admin: approve teams that are new to FRC Manager, and manage super admins. */
export default async function AdminPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isSuperAdmin: true, status: true } });
  if (!me?.isSuperAdmin || me.status !== "ACTIVE") redirect("/dashboard");

  const [pending, reviewed, admins, emailSettings, outOfTime, invites] = await Promise.all([
    prisma.team.findMany({
      where:   { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select:  {
        id: true, teamNumber: true, name: true, createdAt: true, headMentorCheckSentAt: true, headMentorCheckSentCount: true,
        users: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, emailVerified: true, registrationNote: true, createdAt: true } },
      },
    }),
    prisma.team.findMany({
      where:   { status: { in: ["ACTIVE", "DENIED"] }, reviewedAt: { not: null } },
      orderBy: { reviewedAt: "desc" },
      take:    20,
      select:  { id: true, teamNumber: true, status: true, reviewedAt: true, reviewedBy: { select: { name: true } } },
    }),
    prisma.user.findMany({
      where:   { isSuperAdmin: true },
      orderBy: { name: "asc" },
      select:  { id: true, name: true, email: true, team: { select: { teamNumber: true } } },
    }),
    getTeamRequestEmailSettings(),
    // Head Mentors who can't get in until they set up two-factor (a team's other mentors are its Head Mentor's to help)
    prisma.user.findMany({
      where:   {
        status: "ACTIVE", deletedAt: null, isSuperAdmin: false, team: { status: "ACTIVE" }, twoFactorDueAt: { lte: new Date() },
        roles: { some: { role: "HEAD_MENTOR" } }, OR: [{ twoFactor: null }, { twoFactor: { enabledAt: null } }],
      },
      orderBy: { twoFactorDueAt: "desc" },
      select:  { id: true, name: true, email: true, team: { select: { teamNumber: true } } },
    }),
    pendingAdminInvites(),
  ]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <nav className="text-small text-(--color-text-secondary) mb-1">
          <Link href="/settings/profile" className="hover:text-(--color-primary)">Settings</Link>
          <span className="mx-2">›</span>Team approvals
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle>Team approvals</PageTitle>
          <Link href="/settings/admin/stats" className="text-sm font-medium text-(--color-secondary) hover:underline">Team statistics →</Link>
        </div>
        <p className="text-body text-(--color-text-secondary) mt-1">
          Teams new to FRC Manager wait here until a super admin approves them. Approving makes the person who
          registered the team its Head Mentor; they approve everyone else on their team.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-h2 text-(--color-text-primary)">
          Waiting for approval <span className="text-small font-normal text-(--color-text-secondary)">({pending.length})</span>
        </h2>
        {pending.length === 0 ? (
          <div className="card text-small text-(--color-text-secondary)">
            No teams are waiting. You&apos;ll get a notification when one registers.
          </div>
        ) : (
          pending.map((t) => {
            const [founder, ...others] = t.users;
            return (
              <div key={t.id} className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-h3 text-(--color-text-primary)">Team {t.teamNumber}</p>
                    <p className="text-small text-(--color-text-secondary)">Registered {formatDate(t.createdAt)}</p>
                  </div>
                  <TeamReviewButtons teamId={t.id} teamNumber={t.teamNumber} founderName={founder?.name ?? null} />
                </div>
                {founder ? (
                  <div className="rounded-md bg-(--color-surface-overlay) px-3 py-2.5 text-sm space-y-0.5">
                    <p className="text-(--color-text-primary)">
                      <span className="font-medium">{founder.name}</span>
                      <span className="text-(--color-text-secondary) break-all"> · {founder.email}</span>
                    </p>
                    <p className="text-small text-(--color-text-secondary)">
                      {founder.emailVerified
                        ? "Email confirmed"
                        : <span className="text-(--color-warning)">Email not confirmed yet — anyone can type any address when registering</span>}
                      {" · "}Becomes Head Mentor when approved
                    </p>
                    {founder.registrationNote && (
                      <p className="text-small italic text-(--color-text-primary) pt-1">&ldquo;{founder.registrationNote}&rdquo;</p>
                    )}
                    {/* The "are you the Head Mentor?" email (super admins on CC) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <p className="text-small text-(--color-text-secondary)">
                        {t.headMentorCheckSentAt
                          ? <>Head Mentor check emailed {formatDate(t.headMentorCheckSentAt)}{t.headMentorCheckSentCount > 1 && ` (sent ${t.headMentorCheckSentCount} times)`}</>
                          : <span className="text-(--color-warning)">Head Mentor check not emailed yet</span>}
                      </p>
                      <TeamRequestEmailButton teamId={t.id} teamNumber={t.teamNumber} email={founder.email} sent={!!t.headMentorCheckSentAt} />
                    </div>
                  </div>
                ) : (
                  <p className="text-small text-(--color-text-secondary)">No one is waiting to join this team.</p>
                )}
                {others.length > 0 && (
                  <p className="text-small text-(--color-text-secondary)">
                    Also waiting to join: {others.map((u) => u.name).join(", ")} — their new Head Mentor reviews them.
                  </p>
                )}
              </div>
            );
          })
        )}
      </section>

      {reviewed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-h2 text-(--color-text-primary)">Recently reviewed</h2>
          <div className="card divide-y divide-(--color-border) p-0">
            {reviewed.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="text-sm text-(--color-text-primary)">Team {t.teamNumber}</span>
                <span className="flex items-center gap-2 text-small text-(--color-text-secondary)">
                  <Badge variant={t.status === "ACTIVE" ? "success" : "danger"}>{t.status === "ACTIVE" ? "Approved" : "Denied"}</Badge>
                  {t.reviewedAt && formatDate(t.reviewedAt)}{t.reviewedBy && ` · ${t.reviewedBy.name}`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <TeamRequestEmailSettings saved={emailSettings} defaults={DEFAULT_TEAM_REQUEST_EMAIL} placeholders={TEAM_REQUEST_PLACEHOLDERS} />

      <ResetTwoFactor />

      {outOfTime.length > 0 && (
        <section className="card space-y-3">
          <div>
            <h2 className="text-h3 text-(--color-text-primary)">Head Mentors out of time for two-factor</h2>
            <p className="mt-0.5 text-small text-(--color-text-secondary)">
              They can set it up when they sign in, and nothing else until then. If one can&apos;t right now, give them 5 more days once you&apos;re sure it&apos;s really them.
            </p>
          </div>
          <ul className="divide-y divide-(--color-border)">
            {outOfTime.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0 text-sm text-(--color-text-primary)">
                  {u.name} <span className="break-all text-(--color-text-secondary)">· Team {u.team?.teamNumber} · {u.email}</span>
                </span>
                <MoreTimeButton userId={u.id} name={u.name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <SuperAdmins
        currentUserId={session.user.id}
        admins={admins.map((a) => ({ id: a.id, name: a.name, email: a.email, teamNumber: a.team?.teamNumber ?? null }))}
        invites={invites.map((i) => ({ id: i.id, email: i.email, emailSent: i.emailSent, until: formatDate(i.expiresAt) }))}
      />
    </div>
  );
}
