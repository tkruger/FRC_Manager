import { prisma } from "@/lib/prisma";
import { headMentor } from "@/lib/data-transfer/access";
import { exportZipStream, loadExport } from "@/lib/data-transfer/export-server";

// The team's tools, locations, packing plan and inventory (active season), with photos, as a zip
// to import on the test site. Head Mentors only (see /settings/data-transfer).

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Streaming many photos out of the database takes a while
export const maxDuration = 300;

export async function GET() {
  const hm = await headMentor();
  if (!hm) return new Response("Not found", { status: 404 });

  const { data, sources } = await loadExport(prisma, hm.teamId);
  const day = data.exportedAt.slice(0, 10);
  console.info(`[data-transfer] export team ${data.team.number}: ${data.tools.length} tools, ${data.inventoryItems.length} items, ${sources.size} photos`);
  return new Response(exportZipStream(prisma, hm.teamId, data, sources), {
    headers: {
      "Content-Type":        "application/zip",
      "Content-Disposition": `attachment; filename="frc-data-${data.team.number}-${day}.zip"`,
      "Cache-Control":       "private, no-store",
    },
  });
}
