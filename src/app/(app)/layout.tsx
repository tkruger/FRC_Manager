import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ScrollReset } from "@/components/layout/ScrollReset";
import { BroadcastOverlay } from "@/components/broadcast/BroadcastOverlay";
import { AppTour } from "@/components/tour/AppTour";
import type { TourAudience } from "@/components/tour/tour-steps";
import { audienceOf } from "@/lib/audience";
import { FeedbackDialog, FeedbackLink } from "@/components/feedback/Feedback";
import { MessageSquareText } from "lucide-react";
import { TopNav } from "@/components/layout/TopNav";
import { prisma } from "@/lib/prisma";
import { AnimatedBackground } from "@/components/providers/AnimatedBackground";
import { PushPrompt } from "@/components/notifications/PushPrompt";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Toaster } from "@/components/ui/toast";
import { ViewportFix } from "@/components/layout/ViewportFix";
import Link from "next/link";
import { SOURCE_URL } from "@/components/legal/LegalPage";
import { APP_VERSION } from "@/lib/version";
import { ViewOnlyBanner, ViewOnlyProvider } from "@/components/access/ViewOnly";
import { isViewOnly } from "@/lib/access/read-only";
import { canCoordinate, isCleared } from "@/lib/volunteers";
import { isTestSite } from "@/lib/test-site";
import { noteActiveToday } from "@/lib/active-days";
import { cookies } from "next/headers";
import { twoFactorNudge } from "@/lib/security/two-factor-rules";
import { FALLBACK_TIMEZONE, isValidTimezone } from "@/lib/notify/time";
import { TwoFactorBanner } from "@/components/security/TwoFactorBanner";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session) redirect("/login");
  // Signed up with Google or Discord: choose a team first, then wait to be approved
  // (Their session carries no team until they're approved — see the jwt callback in lib/auth.ts)
  if (session.user.pendingTeam) redirect("/pending");
  if (session.user.status === "PENDING") redirect("/register/finish");

  let pendingMemberCount = 0;
  let unreadNotificationCount = 0;
  let activeSeasonName: string | null = null;
  const viewOnly = isViewOnly(session.user.roles);
  let canVolunteer = false;
  let offerTour = false;
  let nudge: Awaited<ReturnType<typeof twoFactorNudge>> = null;
  let nudgeDate = "";
  const roles = session.user.roles as string[];
  const tourAudience: TourAudience = roles.includes("HEAD_MENTOR") ? "head_mentor" : audienceOf(roles);

  if (session.user.teamId) {
    noteActiveToday(session.user.id, session.user.teamId);
    const isAdmin = session.user.roles.some((r) => ["HEAD_MENTOR", "TEAM_LEADERSHIP"].includes(r));

    const [activeSeason, pendingCount, unreadCount, me, tour, twoFactor] = await Promise.all([
      prisma.season.findFirst({ where: { teamId: session.user.teamId, isActive: true }, select: { name: true } }),
      isAdmin
        ? prisma.user.count({ where: { teamId: session.user.teamId, status: "PENDING" } })
        : Promise.resolve(0),
      prisma.notification.count({ where: { userId: session.user.id, read: false } }),
      viewOnly
        ? prisma.user.findUnique({ where: { id: session.user.id }, select: { volunteerClearedAt: true, volunteerClearedUntil: true } })
        : Promise.resolve(null),
      prisma.user.findUnique({ where: { id: session.user.id }, select: { tourSeenAt: true, timezone: true, team: { select: { timezone: true } } } }),
      twoFactorNudge(session.user.id, roles, !!session.user.isSuperAdmin),
    ]);
    // The app tour, until they've finished or skipped it
    offerTour = !!tour && !tour.tourSeenAt;
    // Two-factor: mentors see how long they have; others who should can put it off for a week
    if (twoFactor?.kind === "required" || (twoFactor && !(await cookies()).has("frc-2fa-later"))) nudge = twoFactor;
    if (nudge?.kind === "required") {
      nudgeDate = nudge.dueAt.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: [tour?.timezone, tour?.team?.timezone].find(isValidTimezone) ?? FALLBACK_TIMEZONE });
    }
    canVolunteer = !!me && isCleared(me);

    pendingMemberCount = pendingCount;
    unreadNotificationCount = unreadCount;
    activeSeasonName = activeSeason?.name ?? null;
  } else {
    // A super admin who isn't on a team
    unreadNotificationCount = await prisma.notification.count({ where: { userId: session.user.id, read: false } });
  }

  return (
    <div className="min-h-screen bg-(--color-surface)">
      {/* Animated background — orbs + mouse follower, sits behind all content */}
      <AnimatedBackground />

      {/* App shell — z-index 1 so it sits above background orbs */}
      <div id="app-shell">
        <TopNav
          session={session}
          pendingMemberCount={pendingMemberCount}
          unreadNotificationCount={unreadNotificationCount}
          activeSeasonName={activeSeasonName}
          testSite={await isTestSite()}
        />
        {/* pt-14 clears the top nav; the bottom padding clears the mobile tab bar and the home-indicator space under it (hidden on lg+) */}
        <main className="pt-safe-nav pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
          {nudge && <TwoFactorBanner due={nudge.kind === "required" ? { date: nudgeDate, days: nudge.days } : null} />}
          {viewOnly && <ViewOnlyBanner canVolunteer={canVolunteer} />}
          <ViewOnlyProvider viewOnly={viewOnly}>{children}</ViewOnlyProvider>
          <footer className="no-print px-4 pb-8 pt-10 text-center text-xs text-(--color-text-secondary)">
            <div className="mb-3">
              <FeedbackLink className="inline-flex items-center gap-1.5 rounded-full bg-(--color-secondary)/10 px-3 py-1.5 text-sm font-medium text-(--color-secondary) ring-1 ring-(--color-secondary)/30 hover:bg-(--color-secondary)/20">
                <MessageSquareText className="h-4 w-4" aria-hidden strokeWidth={2} />
                Give feedback
              </FeedbackLink>
            </div>
            <Link href="/terms" className="hover:text-(--color-primary)">Terms of Service</Link>
            <span className="mx-2">·</span>
            <Link href="/privacy" className="hover:text-(--color-primary)">Privacy Policy</Link>
            <span className="mx-2">·</span>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="hover:text-(--color-primary)">Source code</a>
            <span className="mx-2">·</span>
            {/* What's new — opens outside the app (Safari / the browser) from the home-screen app */}
            <a href="/changelog?from=app" target="_blank" rel="noopener noreferrer" className="hover:text-(--color-primary)" title="What's new">v{APP_VERSION}</a>
          </footer>
        </main>
        {/* First visit on a device: offer push notifications (once) */}
        <PushPrompt vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
        <InstallPrompt />
        {/* iOS: keeps the tab bar at the bottom after the keyboard closes */}
        <ViewportFix />
        {/* Home-screen app: each page starts at the top of its scroller */}
        <ScrollReset />
        {/* "Saved" confirmations after edits */}
        <Toaster />
        {/* Give feedback — opened from the footer and the profile menu */}
        <Suspense fallback={null}><FeedbackDialog /></Suspense>
        {/* The app tour (first visit to Home; again from the profile menu) */}
        <Suspense fallback={null}><AppTour audience={tourAudience} coordinator={canCoordinate(roles)} offer={offerTour} vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? null} /></Suspense>
        {/* A broadcast message opened from its notification */}
        <Suspense fallback={null}><BroadcastOverlay /></Suspense>
      </div>
    </div>
  );
}
