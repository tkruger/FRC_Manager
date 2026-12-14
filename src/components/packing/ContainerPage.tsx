// A container's page (a toolbox, tote, shelf…), shared by /packing/c/[id] (things that go to
// competitions) and /tools/locations/[id] (places in the shop). Server component: loads the
// container and renders its header and body. A drawer or section has no page of its own — its
// link goes to its container's page at #loc-<drawerId>.

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { isViewOnly } from "@/lib/access/read-only";
import { canEditLocations } from "@/lib/packing";
import { childKindFor, locationHref, locationKindLabel } from "@/lib/locations";
import { loadContainerDetail } from "./container-data";
import { CONTAINER_ACTIONS } from "./container-actions";
import { ContainerDetail } from "./ContainerDetail";

export async function ContainerPage({ id, from }: {
  id: string;
  /** Which section it's opened under: the breadcrumb and where Delete goes back to */
  from: "packing" | "tools";
}) {
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;

  const canEdit = canEditLocations(session.user.roles) && !isViewOnly(session.user.roles);
  const res = await loadContainerDetail(prisma, teamId, id, { forEditor: canEdit });
  if (!res) notFound();
  if ("drawerOf" in res) redirect(locationHref(res.drawerOf, res.drawerId));

  const { data } = res;
  const { container } = data;
  const childWord = childKindFor(container.kind) === "DRAWER" ? "drawer" : "section";
  const kindWord = locationKindLabel(container.kind).toLowerCase();
  const backHref = from === "packing" ? "/packing" : "/tools/locations";

  const breadcrumb = from === "packing"
    ? <><Link href="/packing" className="hover:text-(--color-primary)">Packing</Link><span className="mx-2">›</span>{container.name}</>
    : <>
        <Link href="/tools" className="hover:text-(--color-primary)">Tools</Link><span className="mx-2">›</span>
        <Link href="/tools/locations" className="hover:text-(--color-primary)">Locations</Link><span className="mx-2">›</span>{container.name}
      </>;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        breadcrumb={breadcrumb}
        title={container.name}
        help="packing"
        subtitle={<span className="flex flex-wrap items-center gap-2 pt-1">
          <Badge variant="neutral">{locationKindLabel(container.kind)}</Badge>
          <span className="font-mono text-sm text-(--color-text-secondary)">{container.code}</span>
          {container.travels
            ? <Badge variant="info">Goes to competitions</Badge>
            : <Badge variant="neutral">Stays in the shop</Badge>}
        </span>}
        items={[
          canEdit && { kind: "action", place: "secondary", icon: "edit", label: "Edit", action: CONTAINER_ACTIONS.edit },
          canEdit && { kind: "action", place: "menu", icon: "plus", label: `Add a ${childWord}`, action: CONTAINER_ACTIONS.addArea },
          from === "tools" && container.travels && { kind: "link", place: "menu", label: "Open in Packing", href: locationHref(container) },
          from === "packing" && { kind: "link", place: "menu", label: "All locations", href: "/tools/locations" },
          canEdit && { kind: "action", place: "menu", danger: true, label: `Delete ${kindWord}`, action: CONTAINER_ACTIONS.remove },
        ]}
      />
      <ContainerDetail {...data} canEdit={canEdit} backHref={backHref} />
    </div>
  );
}
