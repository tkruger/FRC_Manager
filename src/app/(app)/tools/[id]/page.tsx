import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Maximize2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { ZoomablePhoto } from "@/components/ui/PhotoViewer";
import { formatCurrency, formatDate } from "@/lib/utils";
import { isViewOnly } from "@/lib/access/read-only";
import { canEditTools, toolTypeLabel } from "@/lib/tools/folders";
import { TOOL_ROW_INCLUDE } from "@/lib/tools/groups";
import { CONDITION_BADGE, isAvailable, toolRow } from "../tool-helpers";
import { CheckinButton } from "../CheckinButton";
import { CheckoutForm } from "./CheckoutForm";
import { BarcodePanel } from "./BarcodePanel";
import { RetireToolButton } from "./RetireToolButton";
import { HomeLink } from "./HomeLink";
import { conditionLabel, groupSettingLines, spaceLabel } from "./unit-labels";

// One tool (a unit of its tool group): check it out or in, its QR code, what it has of its own
// and what it takes from its group.

export default async function ToolPage({ params }: { params: Promise<{ id: string }> }) {
  const { id }  = await params;
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");

  const found = await prisma.tool.findFirst({
    where:   { id, teamId: session.user.teamId },
    include: TOOL_ROW_INCLUDE,
  });
  if (!found) notFound();
  const tool = toolRow(found);
  const retired = found.retired;

  const [history, cert] = await Promise.all([
    prisma.toolCheckout.findMany({
      where:   { toolId: id, returnedAt: { not: null } },
      orderBy: { returnedAt: "desc" },
      take:    5,
      select:  { id: true, checkedOutAt: true, returnedAt: true, returnCondition: true, user: { select: { name: true } } },
    }),
    tool.requiresCertification && tool.certificationName
      ? prisma.userCertification.findFirst({ where: { userId: session.user.id, certName: tool.certificationName, status: "ACTIVE" }, select: { id: true } })
      : Promise.resolve({ id: "" }),
  ]);
  const hasCert = !!cert;
  const viewOnly = isViewOnly(session.user.roles);
  const canEdit = canEditTools(session.user.roles) && !viewOnly;
  const available = isAvailable(tool) && !retired;
  const c = tool.checkout;
  const overdue = c ? new Date(c.expectedReturn) < new Date() : false;
  const label = `${tool.name}${tool.assetTag ? ` ${tool.assetTag}` : ""}`;
  const groupHref = `/tools/groups/${tool.groupId}`;

  const own = [
    { label: "Asset tag",     value: tool.assetTag ?? "—" },
    { label: "Serial number", value: tool.serialNumber ?? "—" },
    { label: "Home location", value: <HomeLink tool={tool} /> },
    { label: "Space",         value: spaceLabel(tool.space) },
    { label: "Manufacturer",  value: tool.manufacturer ?? "—" },
    { label: "Model",         value: tool.model ?? "—" },
  ];
  const fromGroup = [
    { label: "Folder", value: `${toolTypeLabel(tool.toolType)}${tool.subcategoryName ? ` › ${tool.subcategoryName}` : ""}` },
    ...groupSettingLines(tool, formatCurrency),
  ];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {retired && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 py-3" style={{ borderLeftColor: "var(--color-warning)" }}>
          <p className="text-sm text-(--color-text-primary)">
            <span className="font-semibold">Retired</span>
            <span className="text-(--color-text-secondary)"> — it isn&apos;t on the tools list and can&apos;t be checked out.</span>
          </p>
          {canEdit && <RetireToolButton toolId={tool.id} label={label} retired />}
        </div>
      )}

      <PageHeader
        breadcrumb={<>
          <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link>
          <span className="mx-2">›</span>{toolTypeLabel(tool.toolType)}
          {tool.subcategoryName && <><span className="mx-2">›</span>{tool.subcategoryName}</>}
          <span className="mx-2">›</span><Link href={groupHref} className="hover:text-(--color-primary)">{tool.name}</Link>
        </>}
        title={<>
          <Link href={groupHref} className="hover:text-(--color-primary) hover:underline">{tool.name}</Link>
          {tool.assetTag && <span className="font-normal text-(--color-text-secondary)"> · {tool.assetTag}</span>}
        </>}
        help="tools"
        subtitle={<span className="flex flex-wrap gap-2 pt-1">
          <Badge variant={CONDITION_BADGE[tool.condition] ?? "neutral"}>{conditionLabel(tool.condition)}</Badge>
          {!retired && <Badge variant={available ? "success" : "danger"}>{available ? "Available" : c ? "Checked out" : "Unavailable"}</Badge>}
          {tool.requiresCertification && <Badge variant="warning">{tool.certificationName ?? "Certification needed"}</Badge>}
        </span>}
        items={[
          canEdit && !retired && { kind: "link", place: "secondary", icon: "edit", label: "Edit tool", href: `/tools/${tool.id}/edit` },
          { kind: "link", place: "menu", label: `All ${tool.name} tools`, href: groupHref },
          { kind: "link", place: "menu", label: "Scan", href: "/tools/scan" },
        ]}
      />

      {/* Checked out: who has it */}
      {c && (
        <section className="card flex flex-wrap items-center justify-between gap-3" aria-label="Checked out">
          <div>
            <p className="text-sm font-medium text-(--color-text-primary)">
              Checked out by {c.userId === session.user.id ? "you" : c.userName}
            </p>
            <p className={`text-small ${overdue ? "font-medium text-(--color-danger)" : "text-(--color-text-secondary)"}`}>
              Due {formatDate(c.expectedReturn)}{overdue ? " — overdue" : ""}
            </p>
          </div>
          {(c.userId === session.user.id || canEdit) && <CheckinButton checkoutId={c.id} toolName={label} />}
        </section>
      )}

      {!retired && available && !viewOnly && (
        hasCert ? (
          <section className="card" aria-labelledby="checkout-heading">
            <h2 id="checkout-heading" className="text-h3 text-(--color-text-primary) mb-4">Check out</h2>
            <CheckoutForm toolId={tool.id} />
          </section>
        ) : (
          <div className="rounded-md bg-(--color-warning)/10 border border-(--color-warning)/20 px-4 py-3">
            <p className="text-sm font-medium text-(--color-warning)">
              You need <strong>{tool.certificationName}</strong> certification to check out this tool. Ask a Safety Captain, Inventory Admin or Head Mentor.
            </p>
          </div>
        )
      )}

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <section className="card space-y-3" aria-labelledby="photo-heading">
          <div className="flex items-center justify-between gap-2">
            <h2 id="photo-heading" className="text-h3 text-(--color-text-primary)">Photo</h2>
            {canEdit && !retired && (
              <Link href={`/tools/${tool.id}/edit`} className="text-small font-medium text-(--color-secondary) hover:underline">
                {tool.ownImage ? "Change" : "Add its own"}
              </Link>
            )}
          </div>
          {tool.image ? (
            <figure className="space-y-1">
              <ZoomablePhoto src={tool.image} alt={tool.name} className="w-full rounded-lg border border-(--color-border) bg-(--color-surface-overlay)"
                imgClassName="mx-auto max-h-72 w-full object-contain">
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">
                  <Maximize2 className="h-3 w-3" aria-hidden /> Tap to zoom
                </span>
              </ZoomablePhoto>
              {!tool.ownImage && <figcaption className="text-small text-(--color-text-secondary)">The tool group&apos;s photo</figcaption>}
            </figure>
          ) : (
            <p className="text-small text-(--color-text-secondary)">No photo yet. Add one on the <Link href={groupHref} className="text-(--color-secondary) hover:underline">tool group&apos;s page</Link>.</p>
          )}
        </section>
        <BarcodePanel toolId={tool.id} toolName={tool.name} assetTag={tool.assetTag} />
      </div>

      <section className="card space-y-3" aria-labelledby="details-heading">
        <h2 id="details-heading" className="text-h3 text-(--color-text-primary)">This tool</h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {own.map((m) => (
            <div key={m.label} className="min-w-0 rounded-md bg-(--color-surface-overlay) px-3 py-2">
              <dt className="text-label text-(--color-text-secondary)">{m.label}</dt>
              <dd className="mt-0.5 break-words text-sm font-medium text-(--color-text-primary)">{m.value}</dd>
            </div>
          ))}
        </dl>
        {tool.notes && (
          <div>
            <p className="text-label text-(--color-text-secondary) mb-1">Notes</p>
            <p className="text-sm text-(--color-text-primary) whitespace-pre-wrap break-words">{tool.notes}</p>
          </div>
        )}
      </section>

      <section className="card space-y-2" aria-labelledby="group-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="group-heading" className="text-h3 text-(--color-text-primary)">Set on the tool group</h2>
          <Link href={groupHref} className="text-small font-medium text-(--color-secondary) hover:underline">
            {canEdit ? "Change on the group's page" : `All ${tool.name} tools`} →
          </Link>
        </div>
        <p className="text-small text-(--color-text-secondary)">Every {tool.name} shares these.</p>
        <dl className="divide-y divide-(--color-border)">
          {fromGroup.map((m) => (
            <div key={m.label} className="flex justify-between gap-3 py-2">
              <dt className="text-small text-(--color-text-secondary)">{m.label}</dt>
              <dd className="min-w-0 break-words text-right text-sm text-(--color-text-primary)">{m.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {history.length > 0 && (
        <section className="card" aria-labelledby="history-heading">
          <h2 id="history-heading" className="text-h3 text-(--color-text-primary) mb-2">Recent checkouts</h2>
          <ul className="divide-y divide-(--color-border)">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-sm text-(--color-text-primary)">{h.user.name}</span>
                <span className="text-small text-(--color-text-secondary)">
                  {formatDate(h.checkedOutAt)} – {formatDate(h.returnedAt)}
                  {h.returnCondition && <> · returned {conditionLabel(h.returnCondition).toLowerCase()}</>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {canEdit && !retired && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-border) pt-4">
          <p className="text-small text-(--color-text-secondary)">Lost, broken or sold? Retiring hides this tool but keeps its history.</p>
          <RetireToolButton toolId={tool.id} label={label} retired={false} checkedOut={!!c} />
        </div>
      )}
    </div>
  );
}
