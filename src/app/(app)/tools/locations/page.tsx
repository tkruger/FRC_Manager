import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/PageHeader";
import { isViewOnly } from "@/lib/access/read-only";
import { canEditLocations } from "@/lib/packing";
import { loadLocationTree } from "@/lib/locations-server";
import { LOCATIONS_ACTIONS } from "@/components/packing/container-actions";
import { LocationsClient, type LocationRow } from "./LocationsClient";

// Every place tools live or travel in: shelves, cabinets, toolboxes, totes… A–Z, each with its
// drawers or sections, codes and QR codes. Each opens its own page.

export default async function ToolLocationsPage() {
  const session = await auth();
  if (!session?.user?.teamId) redirect("/dashboard");
  const teamId = session.user.teamId;
  const canEdit = canEditLocations(session.user.roles) && !isViewOnly(session.user.roles);

  const tree = await loadLocationTree(prisma, teamId);
  const locations: LocationRow[] = tree.map((t) => ({
    id: t.id, name: t.name, code: t.code, kind: t.kind as string, travels: t.travels,
    tools: t._count.homeTools, lines: t._count.packLines,
    children: t.children.map((c) => ({ id: c.id, name: c.name, code: c.code, kind: c.kind as string, tools: c._count.homeTools, lines: c._count.packLines })),
  }));

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Tool locations"
        help="tools"
        breadcrumb={<><Link href="/tools" className="hover:text-(--color-primary)">Tools</Link><span className="mx-2">›</span>Locations</>}
        subtitle="Shelves, cabinets, toolboxes and totes, and their drawers. Each has a code (LOC-0001): scan a tool, then a location's code, to put the tool there."
        items={[
          canEdit && { kind: "action", place: "primary", icon: "plus", label: "Location", action: LOCATIONS_ACTIONS.add },
          { kind: "link", place: "secondary", label: "Packing", href: "/packing" },
        ]}
      />
      <LocationsClient locations={locations} canEdit={canEdit} />
    </div>
  );
}
