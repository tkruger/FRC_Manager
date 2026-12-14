import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { Markdown } from "@/components/markdown/Markdown";
import { formatCurrency } from "@/lib/utils";
import { isViewOnly } from "@/lib/access/read-only";
import { editableDrafts } from "@/lib/orders/drafts";
import { canEditTools, toolTypeLabel, unitCount } from "@/lib/tools/folders";
import { loadGroupOptions, TOOL_ROW_INCLUDE } from "@/lib/tools/groups";
import { isAvailable, toolRow } from "../../tool-helpers";
import { AddAnotherDialog, EditGroupDialog, MergeGroupDialog, RetireGroupAction } from "./GroupActions";
import { GROUP_ACTIONS } from "./group-actions";
import { GroupPhotoPanel } from "./GroupPhotoPanel";
import { RetiredUnits, UnitCards } from "./UnitCards";
import { OrderAnotherButton } from "./OrderAnotherButton";

// A tool group (Cordless drill): its photo, description and shared settings, and each of its
// tools with its own tag, condition and checkout. Archived groups (every tool retired) still open.

export default async function ToolGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;

  const group = await prisma.toolGroup.findFirst({
    where:   { id, teamId },
    include: { subcategory: { select: { id: true, name: true } } },
  });
  if (!group) notFound();

  const viewOnly = isViewOnly(session.user.roles);
  const canEdit = canEditTools(session.user.roles) && !viewOnly;

  const [tools, cert, options, vendors, myDrafts] = await Promise.all([
    prisma.tool.findMany({ where: { groupId: id, teamId }, include: TOOL_ROW_INCLUDE, orderBy: [{ assetTag: "asc" }, { createdAt: "asc" }] }),
    group.requiresCertification && group.certificationName
      ? prisma.userCertification.findFirst({ where: { userId: session.user.id, certName: group.certificationName, status: "ACTIVE" }, select: { id: true } })
      : Promise.resolve({ id: "" }),
    canEdit ? loadGroupOptions(prisma, teamId, { includeArchived: true }) : Promise.resolve(null),
    canEdit ? prisma.vendor.findMany({ where: { teamId }, select: { name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    viewOnly ? Promise.resolve([]) : prisma.orderDraft.findMany({
      where: { teamId, ...editableDrafts(session.user.id) }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, items: true },
    }),
  ]);
  const drafts = myDrafts.map((d) => ({
    id: d.id, name: d.name,
    items: Array.isArray(d.items) ? d.items.filter((x) => typeof x === "object" && x && String((x as { name?: unknown }).name ?? "").trim()).length : 0,
  }));

  const active = tools.filter((t) => !t.retired).map(toolRow);
  const retired = tools.filter((t) => t.retired);
  const availableCount = active.filter(isAvailable).length;
  const checkedOut = active.filter((t) => t.checkout).length;
  const folder = toolTypeLabel(group.toolType);
  const now = new Date().getTime();

  const settings = [
    { label: "Folder",        value: `${folder}${group.subcategory ? ` › ${group.subcategory.name}` : ""}` },
    { label: "Certification", value: group.requiresCertification ? group.certificationName ?? "Required" : "Not needed" },
    { label: "Maintenance",   value: group.maintenanceIntervalDays ? `Every ${group.maintenanceIntervalDays} days` : "Not set" },
    { label: "Replacement",   value: group.replacementCost != null ? formatCurrency(group.replacementCost) : "Not set" },
    { label: "Part number",   value: group.partNumber ?? "—" },
    { label: "Vendor",        value: group.preferredVendor ?? "—" },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {group.archived && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 py-3" style={{ borderLeftColor: "var(--color-warning)" }}>
          <p className="text-sm text-(--color-text-primary)">
            <span className="font-semibold">Retired</span>
            <span className="text-(--color-text-secondary)"> — every tool in this group is retired, so it isn&apos;t on the tools list.
              {canEdit ? " Restore the group to bring them all back, or add another." : ""}</span>
          </p>
        </div>
      )}

      <PageHeader
        breadcrumb={<>
          <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link>
          <span className="mx-2">›</span>{folder}
          {group.subcategory && <><span className="mx-2">›</span>{group.subcategory.name}</>}
        </>}
        title={group.name}
        help="tools"
        subtitle={<span className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-sm text-(--color-text-secondary)">
            {unitCount(active.length)}{active.length > 0 ? ` · ${availableCount} available` : ""}
          </span>
          {group.requiresCertification && <Badge variant="warning">Needs {group.certificationName ?? "certification"}</Badge>}
          {group.maintenanceIntervalDays && <Badge variant="info">Maintenance every {group.maintenanceIntervalDays} days</Badge>}
          {group.replacementCost != null && <Badge variant="neutral">{formatCurrency(group.replacementCost)} each</Badge>}
        </span>}
        items={[
          !viewOnly && { kind: "action", place: "primary", icon: "plus", label: "Add another", action: GROUP_ACTIONS.add },
          canEdit && { kind: "action", place: "secondary", icon: "edit", label: "Edit group", action: GROUP_ACTIONS.edit },
          !viewOnly && { kind: "link", place: "menu", label: "Add with details", href: `/tools/new?group=${group.id}` },
          canEdit && { kind: "action", place: "menu", label: "Merge into…", action: GROUP_ACTIONS.merge },
          canEdit && { kind: "link", place: "menu", label: "Sub-categories", href: "/tools/subcategories" },
          canEdit && { kind: "action", place: "menu", danger: !group.archived, label: group.archived ? "Restore group" : "Retire group", action: GROUP_ACTIONS.retire },
        ]}
        actions={<>
          {!viewOnly && <OrderAnotherButton drafts={drafts} group={{
            id: group.id, name: group.name, partNumber: group.partNumber, preferredVendor: group.preferredVendor,
            productUrl: group.productUrl, replacementCost: group.replacementCost,
          }} />}
          {!viewOnly && <AddAnotherDialog groupId={group.id} groupName={group.name} />}
          {canEdit && options && <>
            <EditGroupDialog subcategories={options.subcategories} vendors={vendors.map((v) => v.name)} group={{
              id: group.id, name: group.name, toolType: group.toolType, subcategoryId: group.subcategoryId, description: group.description,
              requiresCertification: group.requiresCertification, certificationName: group.certificationName,
              maintenanceIntervalDays: group.maintenanceIntervalDays, replacementCost: group.replacementCost,
              partNumber: group.partNumber, preferredVendor: group.preferredVendor, productUrl: group.productUrl,
            }} />
            <MergeGroupDialog group={{ id: group.id, name: group.name, units: active.length }} groups={options.groups} />
            <RetireGroupAction group={{ id: group.id, name: group.name, units: active.length, checkedOut, archived: group.archived }} />
          </>}
        </>}
      />

      <div className="grid items-start gap-4 md:grid-cols-2">
        <GroupPhotoPanel groupId={group.id} name={group.name} url={group.image} />
        <section className="card space-y-3" aria-labelledby="about-heading">
          <h2 id="about-heading" className="text-h3 text-(--color-text-primary)">About</h2>
          {group.description
            ? <Markdown>{group.description}</Markdown>
            : <p className="text-small text-(--color-text-secondary)">No description yet.{canEdit ? " Add one with Edit group." : ""}</p>}
          <dl className="divide-y divide-(--color-border) border-t border-(--color-border)">
            {settings.map((m) => (
              <div key={m.label} className="flex justify-between gap-3 py-2">
                <dt className="text-small text-(--color-text-secondary)">{m.label}</dt>
                <dd className="min-w-0 break-words text-right text-sm text-(--color-text-primary)">{m.value}</dd>
              </div>
            ))}
            {group.productUrl && (
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-small text-(--color-text-secondary)">Product link</dt>
                <dd className="min-w-0 text-right text-sm">
                  <a href={group.productUrl} target="_blank" rel="noopener noreferrer" className="break-all text-(--color-secondary) hover:underline">
                    {group.productUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section className="space-y-3" aria-labelledby="units-heading">
        <h2 id="units-heading" className="text-h3 text-(--color-text-primary)">
          Tools <span className="text-small font-normal text-(--color-text-secondary)">({active.length})</span>
        </h2>
        {active.length > 0 ? (
          <UnitCards tools={active} groupName={group.name} currentUserId={session.user.id} canEdit={canEdit}
            hasCert={!!cert} certificationName={group.certificationName} now={now} />
        ) : (
          <div className="card py-10 text-center">
            <p className="text-body text-(--color-text-secondary)">No {group.name} in use right now.</p>
            {!viewOnly && <p className="mt-1 text-small text-(--color-text-secondary)">Use Add another to add one{retired.length > 0 && canEdit ? ", or restore a retired one below" : ""}.</p>}
          </div>
        )}
      </section>

      {retired.length > 0 && (
        <RetiredUnits groupName={group.name} canEdit={canEdit}
          tools={retired.map((t) => ({ id: t.id, assetTag: t.assetTag, condition: t.condition, notes: t.notes }))} />
      )}
    </div>
  );
}
