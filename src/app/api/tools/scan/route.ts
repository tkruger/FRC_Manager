import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { resolveScanCode } from "@/lib/scan-code";
import { toolTypeLabel, UNAVAILABLE_CONDITIONS } from "@/lib/tools/folders";

// Look up a scanned code: a tool (asset tag or id), a tool location (LOC-0001) or inventory stock
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.teamId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const teamId = session.user.teamId;

  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "Missing code" }, { status: 400 });

  const found = await resolveScanCode(teamId, code);

  // A location: the tools that live there, by tool group (A–Z, then by asset tag)
  if (found.kind === "location") {
    const tools = await prisma.tool.findMany({
      where:   { teamId, retired: false, homeLocation: found.location.name },
      select:  { id: true, assetTag: true, group: { select: { id: true, name: true, toolType: true } } },
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
    });
    const groups = new Map<string, { id: string; name: string; folder: string; tools: { id: string; assetTag: string | null }[] }>();
    for (const t of tools) {
      const g = groups.get(t.group.id) ?? { id: t.group.id, name: t.group.name, folder: toolTypeLabel(t.group.toolType), tools: [] };
      g.tools.push({ id: t.id, assetTag: t.assetTag });
      groups.set(t.group.id, g);
    }
    return NextResponse.json({ kind: "location", ...found.location, groups: [...groups.values()] });
  }

  // Inventory stock: the scan page opens the item
  if (found.kind === "inventory") return NextResponse.json({ kind: "inventory", ...found.item });

  if (found.kind !== "tool") {
    return NextResponse.json({ error: `Nothing found with code "${code}" — not a tool, location or inventory label` }, { status: 404 });
  }

  const tool = await prisma.tool.findUniqueOrThrow({
    where:  { id: found.tool.id },
    select: {
      id: true, assetTag: true, condition: true, homeLocation: true, image: true,
      group: {
        select: {
          id: true, name: true, toolType: true, image: true, requiresCertification: true, certificationName: true,
          subcategory: { select: { name: true } },
        },
      },
      checkouts: { where: { returnedAt: null }, select: { id: true, user: { select: { name: true } } } },
    },
  });

  // Each tool record is one physical tool; name, folder and certification come from its group
  return NextResponse.json({
    kind: "tool",
    id: tool.id,
    name: tool.group.name,
    groupId: tool.group.id,
    folder: toolTypeLabel(tool.group.toolType),
    subcategory: tool.group.subcategory?.name ?? null,
    image: tool.image ?? tool.group.image,
    certificationName: tool.group.requiresCertification ? tool.group.certificationName : null,
    assetTag: tool.assetTag,
    condition: tool.condition,
    homeLocation: tool.homeLocation,
    available: tool.checkouts.length === 0 && !UNAVAILABLE_CONDITIONS.includes(tool.condition),
    checkouts: tool.checkouts,
  });
}
