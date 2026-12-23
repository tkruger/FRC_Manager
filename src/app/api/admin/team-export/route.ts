import { prisma } from "@/lib/prisma";
import { headMentor } from "@/lib/data-transfer/access";
import { exportZipStream } from "@/lib/data-transfer/export-server";
import { loadTeamExport } from "@/lib/data-transfer/team-export";
import { clearRateLimit, rateLimit } from "@/lib/security/rate-limit";
import { needsFreshCode } from "@/lib/security/two-factor";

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
  // With two-factor on, being signed in isn't enough: a code given in the last few minutes
  if (await needsFreshCode(hm.userId)) return new Response("Enter a code from your authenticator app on the Download team data page first.", { status: 403, headers: text });
  // Once a day for the whole team
  const limit = `team-export:${hm.teamId}`;
  if (!await rateLimit(limit, 1, 24 * 60 * 60)) {
    return new Response("Your team's data was already downloaded in the last 24 hours. Try again tomorrow.", { status: 429, headers: text });
  }

  // One that failed before it started doesn't use up the day's download
  const { data, sources, files } = await loadTeamExport(prisma, hm.teamId).catch(async (e) => { await clearRateLimit(limit); throw e; });
  console.info(`[team-export] team ${data.team.number} by ${hm.userId}: ${sources.size} photos`);
  return new Response(exportZipStream(prisma, hm.teamId, data, sources, files), {
    headers: {
      "Content-Type":        "application/zip",
      "Content-Disposition": `attachment; filename="frc-manager-team-${data.team.number}-${data.exportedAt.slice(0, 10)}.zip"`,
      "Cache-Control":       "private, no-store",
    },
  });
}
