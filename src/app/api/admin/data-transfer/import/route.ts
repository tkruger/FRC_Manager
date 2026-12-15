import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { gunzipSync, strFromU8 } from "fflate";
import { prisma } from "@/lib/prisma";
import { headMentor, importAllowed, sameOrigin } from "@/lib/data-transfer/access";
import { applyPlan, buildPlan, parseTransfer } from "@/lib/data-transfer/import-server";

// Importing a data transfer zip (test site only). The page reads the zip and sends its data.json,
// gzipped, as { step, data, photos }:
//   step "plan"    what would be added and what's already here, and which photos to upload
//   step "commit"  add it (photos: key → the address the photos route gave each)
// Only adds: nothing on the site is changed or deleted (see import-server.ts).

export const runtime = "nodejs";
export const maxDuration = 300;

/** Largest data.json, unzipped (a team's worth is a few MB) */
const MAX_JSON_BYTES = 60 * 1024 * 1024;

export async function POST(req: Request) {
  const hm = await headMentor();
  if (!hm) return new NextResponse("Not found", { status: 404 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  if (!await importAllowed()) return NextResponse.json({ error: "Importing only works on the test site." }, { status: 403 });

  let body: { step?: unknown; data?: unknown; photos?: unknown };
  try {
    const gz = new Uint8Array(await req.arrayBuffer());
    // The unzipped size is in the last 4 bytes: refuse a "zip bomb" before unpacking it
    const size = gz.length >= 4 ? (gz[gz.length - 4] | (gz[gz.length - 3] << 8) | (gz[gz.length - 2] << 16) | (gz[gz.length - 1] << 24)) >>> 0 : 0;
    if (!size) throw new Error("not gzip");
    if (size > MAX_JSON_BYTES) return NextResponse.json({ error: "That data is too large to import." }, { status: 413 });
    body = JSON.parse(strFromU8(gunzipSync(gz, { out: new Uint8Array(size) })));
  } catch {
    return NextResponse.json({ error: "Couldn't read the data. Choose the zip again." }, { status: 400 });
  }

  const parsed = parseTransfer(body.data);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  if (body.step === "plan") {
    const plan = await buildPlan(prisma, hm.teamId, parsed.data);
    return NextResponse.json({ summary: plan.summary });
  }
  if (body.step !== "commit") return NextResponse.json({ error: "Unknown step." }, { status: 400 });

  const photos: Record<string, string> = {};
  if (body.photos && typeof body.photos === "object" && !Array.isArray(body.photos)) {
    for (const [k, v] of Object.entries(body.photos)) if (typeof v === "string" && v.length <= 200) photos[k] = v;
  }
  try {
    // Worked out again inside the transaction, so it adds to the site as it is right now
    const summary = await prisma.$transaction(async (tx) => {
      const plan = await buildPlan(tx, hm.teamId, parsed.data);
      await applyPlan(tx, hm.teamId, plan, photos);
      return plan.summary;
    }, { timeout: 120_000, maxWait: 10_000 });
    console.info(`[data-transfer] import by ${hm.userId} into team ${hm.teamId} from team ${parsed.data.team.number} (${parsed.data.exportedAt}): added ${JSON.stringify(summary.add)}`);
    for (const p of ["/tools", "/inventory", "/packing", "/settings/data-transfer"]) revalidatePath(p, "layout");
    return NextResponse.json({ summary });
  } catch (e) {
    console.error("[data-transfer] import failed:", e);
    return NextResponse.json({ error: "The import failed and nothing was added. Check the zip and try again." }, { status: 500 });
  }
}
