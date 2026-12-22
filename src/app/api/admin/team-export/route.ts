import { prisma } from "@/lib/prisma";
import { headMentor } from "@/lib/data-transfer/access";
import { exportZipStream } from "@/lib/data-transfer/export-server";
import { loadTeamExport } from "@/lib/data-transfer/team-export";
import { rateLimit } from "@/lib/security/rate-limit";

// Everything the team has, as a zip: spreadsheets, photos and receipts (Settings → Download team data).
// Head Mentors only.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Streaming many photos out of the database takes a while
export const maxDuration = 300;

export async function GET() {
  const hm = await headMentor();
  if (!hm) return new Response("Not found", { status: 404 });
  const text = { "Content-Type": "text/plain; charset=utf-8" };
  if (!await rateLimit(`team-export:${hm.teamId}`, 10, 24 * 60 * 60)) {
    return new Response("Your team's data was downloaded 10 times in the last day. Try again tomorrow.", { status: 429, headers: text });
  }

  const { data, sources, files } = await loadTeamExport(prisma, hm.teamId);
  console.info(`[team-export] team ${data.team.number} by ${hm.userId}: ${sources.size} photos`);
  return new Response(exportZipStream(prisma, hm.teamId, data, sources, files), {
    headers: {
      "Content-Type":        "application/zip",
      "Content-Disposition": `attachment; filename="frc-manager-team-${data.team.number}-${data.exportedAt.slice(0, 10)}.zip"`,
      "Cache-Control":       "private, no-store",
    },
  });
}
