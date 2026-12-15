import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { headMentor } from "@/lib/data-transfer/access";
import { PageHeader } from "@/components/PageHeader";
import { DownloadZip } from "./DataImport";

// Copying the team's tools, locations, pack list and inventory onto the test site: export a zip
// here, import it on the test site. Head Mentors only, and not linked from anywhere — open it by
// its address.

export const dynamic = "force-dynamic";

export default async function DataTransferPage() {
  const hm = await headMentor();
  if (!hm) notFound();
  const { teamId } = hm;

  const season = await prisma.season.findFirst({ where: { teamId, isActive: true }, select: { id: true, name: true } });
  const [tools, locations, lines, items] = await Promise.all([
    prisma.tool.count({ where: { teamId } }),
    prisma.toolLocation.count({ where: { teamId } }),
    prisma.packListItem.count({ where: { teamId } }),
    season ? prisma.baseInventoryItem.count({ where: { seasonId: season.id } }) : Promise.resolve(0),
  ]);
  const stat = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PageHeader
        title="Data transfer"
        subtitle="Copy the team's tools, locations, pack list and inventory from this site to the test site, photos included."
      />

      <section className="card space-y-3">
        <h2 className="text-h3 text-(--color-text-primary)">Export</h2>
        <p className="text-small text-(--color-text-secondary)">
          {[stat(tools, "tool", "tools"), stat(locations, "location", "locations"), stat(lines, "pack list line", "pack list lines"),
            season ? `${stat(items, "inventory item", "inventory items")} (${season.name})` : "no inventory (no active season)"].join(" · ")}
        </p>
        <p className="text-small text-(--color-text-secondary)">
          Downloads a zip of all of it. Tool history, checkouts and past packing aren&apos;t included. On a team with lots of photos it
          can take a minute.
        </p>
        <DownloadZip />
      </section>

      <section className="card space-y-3">
        <h2 className="text-h3 text-(--color-text-primary)">Import</h2>
        <p className="text-small text-(--color-text-secondary)">
          Importing only works on the test site, so a zip can&apos;t mix test data into the team&apos;s real tools and inventory.
          Open this page on the test site and choose the zip there.
        </p>
      </section>
    </div>
  );
}
