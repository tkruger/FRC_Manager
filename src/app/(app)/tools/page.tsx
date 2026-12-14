import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import Link from "next/link";
import { AddToolDialog } from "./AddToolDialog";
import { ToolsClient } from "./ToolsClient";
import { toolRow, type ToolRow } from "./tool-helpers";
import { PageHeader } from "@/components/PageHeader";
import { parseClosedFolders } from "@/components/folders/closed-folders";
import { packProgress } from "@/lib/packing";
import { isViewOnly } from "@/lib/access/read-only";
import { CLOSED_TOOL_FOLDERS_COOKIE, canEditTools } from "@/lib/tools/folders";
import { TOOL_ROW_INCLUDE, loadGroupOptions } from "@/lib/tools/groups";

/** Conditions the Needs maintenance tab lists */
const NEEDS_MAINTENANCE = ["NEEDS_REPAIR", "OUT_OF_SERVICE", "OUT_FOR_MAINTENANCE"];

const VIEWS = ["mine", "checked-out", "overdue", "needs-maintenance"];

export default async function ToolsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  // An unknown tab is All tools
  const { view: requested } = await searchParams;
  const view = VIEWS.find((v) => v === requested);
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;

  const canEdit = canEditTools(session.user.roles);
  const viewOnly = isViewOnly(session.user.roles);

  const [tools, myCerts, packing, packItems, options] = await Promise.all([
    prisma.tool.findMany({
      where:   { teamId, retired: false },
      include: TOOL_ROW_INCLUDE,
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
    }),
    prisma.userCertification.findMany({
      where:  { userId: session.user.id, status: "ACTIVE" },
      select: { certName: true },
    }),
    prisma.packSession.findMany({
      where:   { teamId, finishedAt: null },
      orderBy: { startedAt: "asc" },
      select:  { id: true, competition: { select: { name: true } }, entries: { select: { itemId: true, tool: { select: { groupId: true } } } } },
    }),
    prisma.packListItem.findMany({ where: { teamId, archivedAt: null }, select: { id: true, toolGroupId: true, quantity: true } }),
    loadGroupOptions(prisma, teamId),
  ]);

  const now = new Date();
  const rows: ToolRow[] = tools.map(toolRow);
  /** Each group's own photo (shown on its row; a tool's own photo shows on the tool) */
  const groupImages: Record<string, string | null> = {};
  for (const t of tools) groupImages[t.groupId] = t.group.image;

  const checkedOut = rows.filter((t) => t.checkout);
  const overdue    = checkedOut.filter((t) => new Date(t.checkout!.expectedReturn) < now);
  const mine       = checkedOut.filter((t) => t.checkout!.userId === session.user.id);

  const views = [
    { key: undefined,           label: "All tools" },
    { key: "mine",              label: `Mine (${mine.length})` },
    { key: "checked-out",       label: `Checked out (${checkedOut.length})` },
    { key: "overdue",           label: `Overdue (${overdue.length})` },
    { key: "needs-maintenance", label: "Needs maintenance" },
  ];

  const filtered =
    view === "mine"              ? mine :
    view === "checked-out"       ? checkedOut :
    view === "overdue"           ? overdue :
    view === "needs-maintenance" ? rows.filter((t) => NEEDS_MAINTENANCE.includes(t.condition)) :
    rows;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Tools"
        help="tools"
        subtitle={<>{rows.length} tools · {rows.length - checkedOut.length} in the shop</>}
        items={[
          !viewOnly && { kind: "action", place: "secondary", icon: "plus", label: "Add tool", action: "tools:add" },
          { kind: "link", place: "secondary", label: "Pack lists", href: "/tools/pack" },
          { kind: "link", place: "menu", label: "Locations", href: "/tools/locations" },
          canEdit && { kind: "link", place: "menu", label: "Sub-categories", href: "/tools/subcategories" },
          { kind: "link", place: "primary", label: "Scan", href: "/tools/scan" },
        ]}
        actions={!viewOnly && <AddToolDialog groups={options.groups} subcategories={options.subcategories} action="tools:add" />}
      />

      {/* Packing for a competition: anyone can help */}
      {packing.map((p) => {
        const prog = packProgress(packItems, p.entries);
        return (
          <Link key={p.id} href={`/tools/pack/${p.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-(--color-info)/10 border border-(--color-info)/25 px-4 py-3">
            <span className="text-sm font-medium text-(--color-text-primary)">
              Packing for {p.competition.name} — {prog.packed} of {prog.needed} packed
            </span>
            <span className="text-sm font-medium text-(--color-info)">Help pack →</span>
          </Link>
        );
      })}

      <div className="flex gap-1 border-b border-(--color-border) overflow-x-auto">
        {views.map((v) => (
          <Link key={v.key ?? "all"} href={v.key ? `/tools?view=${v.key}` : "/tools"}
            aria-current={view === v.key ? "page" : undefined}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              view === v.key
                ? "border-(--color-primary) text-(--color-primary)"
                : "border-transparent text-(--color-text-secondary) hover:text-(--color-text-primary)"
            }`}>
            {v.label}
          </Link>
        ))}
      </div>

      {overdue.length > 0 && !view && (
        <Link href="/tools?view=overdue" className="block rounded-md bg-(--color-danger)/10 border border-(--color-danger)/20 px-4 py-3">
          <p className="text-sm font-medium text-(--color-danger)">
            {overdue.length} tool{overdue.length !== 1 ? "s" : ""} overdue for return →
          </p>
        </Link>
      )}

      {filtered.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-body text-(--color-text-secondary) mb-4">
            {view ? "Nothing here right now." : "No tools yet."}
          </p>
          {!view && !viewOnly && <AddToolDialog groups={options.groups} subcategories={options.subcategories} />}
        </div>
      ) : (
        <ToolsClient
          tools={filtered}
          folders={!view}
          subcategories={options.subcategories}
          groupImages={groupImages}
          groups={options.groups}
          canEdit={canEdit}
          currentUserId={session.user.id}
          myCertNames={myCerts.map((c) => c.certName)}
          now={now.getTime()}
          initialClosed={!view ? parseClosedFolders((await cookies()).get(CLOSED_TOOL_FOLDERS_COOKIE)?.value) : []}
        />
      )}
    </div>
  );
}
