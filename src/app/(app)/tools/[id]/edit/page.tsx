import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { isViewOnly } from "@/lib/access/read-only";
import { canEditTools } from "@/lib/tools/folders";
import { loadGroupOptions } from "@/lib/tools/groups";
import { EditToolForm } from "../EditToolForm";
import { ToolImageUploadPanel } from "../ToolImageUploadPanel";
import { RetireToolButton } from "../RetireToolButton";

// Edit one tool (editors): its own photo and fields, and which tool group it's in

export default async function ToolEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id }  = await params;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  if (!canEditTools(session.user.roles) || isViewOnly(session.user.roles)) redirect(`/tools/${id}`);

  const [tool, { groups }] = await Promise.all([
    prisma.tool.findFirst({
      where:  { id, teamId: session.user.teamId },
      select: {
        id: true, groupId: true, assetTag: true, serialNumber: true, manufacturer: true, model: true, homeLocation: true,
        space: true, condition: true, notes: true, image: true, retired: true, updatedAt: true,
        checkouts: { where: { returnedAt: null }, select: { id: true }, take: 1 },
        group: { select: { name: true, image: true } },
      },
    }),
    loadGroupOptions(prisma, session.user.teamId),
  ]);
  if (!tool) notFound();
  const label = `${tool.group.name}${tool.assetTag ? ` ${tool.assetTag}` : ""}`;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        breadcrumb={<>
          <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link>
          <span className="mx-2">›</span><Link href={`/tools/groups/${tool.groupId}`} className="hover:text-(--color-primary)">{tool.group.name}</Link>
          <span className="mx-2">›</span><Link href={`/tools/${tool.id}`} className="hover:text-(--color-primary)">{tool.assetTag ?? "This tool"}</Link>
          <span className="mx-2">›</span><span className="text-(--color-text-primary)">Edit</span>
        </>}
        title={<>Edit {tool.group.name}{tool.assetTag && <span className="font-normal text-(--color-text-secondary)"> · {tool.assetTag}</span>}</>}
        help="tools"
        subtitle="What this one tool has of its own. Name, certification, maintenance and cost are set on its tool group."
        items={[{ kind: "link", place: "secondary", label: "Done", href: `/tools/${tool.id}` }]}
      />

      {tool.retired && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 py-3" style={{ borderLeftColor: "var(--color-warning)" }}>
          <p className="text-sm text-(--color-text-primary)"><span className="font-semibold">Retired</span>
            <span className="text-(--color-text-secondary)"> — restore it to put it back in use.</span></p>
          <RetireToolButton toolId={tool.id} label={label} retired />
        </div>
      )}

      <ToolImageUploadPanel toolId={tool.id} ownImageUrl={tool.image} groupImageUrl={tool.group.image} />

      <section className="card space-y-4" aria-labelledby="edit-heading">
        <h2 id="edit-heading" className="text-h3 text-(--color-text-primary)">Details</h2>
        <EditToolForm key={tool.updatedAt.toISOString()} groups={groups} tool={{
          id: tool.id, groupId: tool.groupId, name: tool.group.name, assetTag: tool.assetTag, serialNumber: tool.serialNumber,
          manufacturer: tool.manufacturer, model: tool.model, homeLocation: tool.homeLocation, space: tool.space,
          condition: tool.condition, notes: tool.notes,
        }} />
      </section>

      {!tool.retired && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-border) pt-4">
          <p className="text-small text-(--color-text-secondary)">Lost, broken or sold? Retiring hides this tool but keeps its history.</p>
          <RetireToolButton toolId={tool.id} label={label} retired={false} checkedOut={tool.checkouts.length > 0} />
        </div>
      )}
    </div>
  );
}
