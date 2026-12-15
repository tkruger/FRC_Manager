import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { headMentor, importAllowed, sameOrigin } from "@/lib/data-transfer/access";
import { MAX_PHOTO_BYTES, MAX_THUMB_BYTES } from "@/lib/data-transfer/format";
import { TEAM_STORAGE_BYTES, sensibleImage, sniffImage } from "@/lib/security/uploads";

// Photos for a data import (test site only): a few at a time (each request stays under the
// hosting limit on request size), stored for the team like any upload. Returns the address of
// each, by its key in the zip; the import then points the new tools and items at them. Ones the
// import ends up not using are removed by the daily sweep (src/lib/photos.ts).
//
// Form fields: photo:<key> (the photo) and thumb:<key> (its small version, optional).
// The usual hourly and daily upload limits don't apply — an import brings hundreds at once.

export const runtime = "nodejs";
export const maxDuration = 60;

const KEY = /^[a-z0-9]{1,64}$/i;
const MAX_PER_REQUEST = 50;

export async function POST(req: Request) {
  const hm = await headMentor();
  if (!hm) return new NextResponse("Not found", { status: 404 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  if (!await importAllowed()) return NextResponse.json({ error: "Importing only works on the test site." }, { status: 403 });

  const form = await req.formData();
  const photos = new Map<string, File>();
  const thumbs = new Map<string, File>();
  for (const [field, value] of form) {
    if (!(value instanceof File)) continue;
    const [kind, key] = field.split(":");
    if (!key || !KEY.test(key)) continue;
    if (kind === "photo") photos.set(key, value);
    if (kind === "thumb") thumbs.set(key, value);
  }
  if (photos.size > MAX_PER_REQUEST) return NextResponse.json({ error: "Too many photos at once." }, { status: 400 });

  // Check each one is a real picture of a sensible size
  const ok: { key: string; type: string; data: Uint8Array; thumb: Uint8Array | null }[] = [];
  const rejected: string[] = [];
  for (const [key, file] of photos) {
    if (file.size === 0 || file.size > MAX_PHOTO_BYTES) { rejected.push(key); continue; }
    const data = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(data.subarray(0, 16));
    if (!kind || !sensibleImage(data, kind.type)) { rejected.push(key); continue; }
    let thumb: Uint8Array | null = null;
    const t = thumbs.get(key);
    if (t && t.size > 0 && t.size <= MAX_THUMB_BYTES) {
      const tb = new Uint8Array(await t.arrayBuffer());
      if (sniffImage(tb.subarray(0, 16))?.type === "image/jpeg" && sensibleImage(tb, "image/jpeg")) thumb = tb;
    }
    ok.push({ key, type: kind.type, data, thumb });
  }

  // The team's storage limit still applies
  const [stored, receipts] = await Promise.all([
    prisma.storedPhoto.aggregate({ where: { teamId: hm.teamId }, _sum: { size: true } }),
    prisma.expenseReceipt.aggregate({ where: { teamId: hm.teamId }, _sum: { size: true } }),
  ]);
  const incoming = ok.reduce((n, p) => n + p.data.length, 0);
  if ((stored._sum.size ?? 0) + (receipts._sum.size ?? 0) + incoming > TEAM_STORAGE_BYTES) {
    return NextResponse.json({ error: "The team's photo storage on this site is full." }, { status: 413 });
  }

  const urls: Record<string, string> = {};
  for (const p of ok) {
    const row = await prisma.storedPhoto.create({
      data:   { teamId: hm.teamId, uploadedById: hm.userId, contentType: p.type, size: p.data.length, data: Buffer.from(p.data), thumb: p.thumb ? Buffer.from(p.thumb) : null },
      select: { id: true },
    });
    urls[p.key] = `/api/photos/${row.id}`;
  }
  return NextResponse.json({ urls, rejected });
}
