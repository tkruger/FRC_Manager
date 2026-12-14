import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManagePacking, packItemTitle } from "@/lib/packing";
import { loadPackingPlan } from "@/lib/packing-server";
import { categoryLabel } from "@/lib/inventory/categories";
import { calendarDayKey } from "@/lib/notify/time";
import { PackSessionClient } from "./PackSessionClient";

/** Packing for one event: every travelling container, drawer by drawer, then the loose items */
export default async function PackSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;

  const pack = await prisma.packSession.findFirst({
    where:   { id, teamId },
    select:  {
      id: true, finishedAt: true,
      competition: { select: { id: true, name: true, startDate: true, location: true } },
      entries: {
        orderBy: { packedAt: "asc" },
        select: {
          id: true, itemId: true, toolId: true, count: true, locationId: true,
          tool:     { select: { groupId: true, assetTag: true, group: { select: { name: true } } } },
          packedBy: { select: { name: true } },
        },
      },
    },
  });
  if (!pack) notFound();

  const [plan, tools] = await Promise.all([
    loadPackingPlan(prisma, teamId, pack),
    // For packing a tool of a group without scanning it
    prisma.tool.findMany({
      where:   { teamId, retired: false },
      select:  { id: true, groupId: true, assetTag: true, group: { select: { name: true } } },
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
    }),
  ]);

  const when = new Date(`${calendarDayKey(pack.competition.startDate)}T12:00:00Z`)
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <nav className="no-print text-small text-(--color-text-secondary)" aria-label="Breadcrumb">
        <Link href="/packing" className="hover:text-(--color-primary)">Packing</Link>
        <span className="mx-2">›</span>{pack.competition.name}
      </nav>
      <PackSessionClient
        sessionId={pack.id}
        title={`Packing for ${pack.competition.name}`}
        subtitle={[when, pack.competition.location].filter(Boolean).join(" · ")}
        competitionId={pack.competition.id}
        finished={!!pack.finishedAt}
        manager={canManagePacking(session.user.roles)}
        locations={plan.locations.map((l) => ({
          id: l.id, name: l.name, code: l.code, kind: l.kind, parentId: l.parentId, travels: l.travels, sortOrder: l.sortOrder,
        }))}
        lines={plan.lines.map((l) => ({
          id: l.id, kind: l.kind, toolGroupId: l.toolGroupId, toolId: l.toolId, locationId: l.locationId, quantity: l.quantity,
          title: packItemTitle(l), notes: l.notes,
          toolRetired: !!l.tool?.retired,
          usuallyHolds: l.subcategory ? `${categoryLabel(l.subcategory.category)} › ${l.subcategory.name}` : null,
        }))}
        homeTools={plan.tools.map((t) => ({
          id: t.id, groupId: t.groupId, homeLocationId: t.homeLocationId, name: t.group.name, assetTag: t.assetTag, condition: t.condition,
        }))}
        entries={pack.entries.map((e) => ({
          id: e.id, itemId: e.itemId, toolId: e.toolId, toolGroupId: e.tool?.groupId ?? null, count: e.count, locationId: e.locationId,
          tool: e.tool ? { name: e.tool.group.name, assetTag: e.tool.assetTag } : null,
          packedBy: e.packedBy?.name ?? null,
        }))}
        tools={tools.map((t) => ({ id: t.id, groupId: t.groupId, name: t.group.name, assetTag: t.assetTag }))}
      />
    </div>
  );
}
