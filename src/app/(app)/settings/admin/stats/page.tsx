import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { loadPlatformStats, parsePeriod } from "@/lib/platform-stats";
import { StatsClient } from "./StatsClient";

/** Super admins: how much each team has in FRC Manager and how much it uses it. Counts only. */
export default async function TeamStatsPage({ searchParams }: { searchParams: Promise<{ days?: string; team?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isSuperAdmin: true, status: true } });
  if (!me?.isSuperAdmin || me.status !== "ACTIVE") redirect("/dashboard");

  const { days, team } = await searchParams;
  const data = await loadPlatformStats(parsePeriod(days));
  const picked = data.teams.find((t) => String(t.number) === team) ?? null;
  const crumb = "hover:text-(--color-primary)";

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        breadcrumb={<>
          <Link href="/settings/admin" className={crumb}>Team approvals</Link><span className="mx-2">›</span>
          {picked
            ? <><Link href={`/settings/admin/stats?days=${data.period}`} className={crumb}>Team statistics</Link><span className="mx-2">›</span>Team {picked.number}</>
            : "Team statistics"}
        </>}
        title={picked ? `Team ${picked.number}` : "Team statistics"}
        subtitle={picked ? picked.name : "How much each team has in FRC Manager and how much it's used. Counts only, never a team's own data."}
      />
      <StatsClient data={data} teamNumber={picked?.number ?? null} />
    </div>
  );
}
