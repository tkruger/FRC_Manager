import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { resolveScanCode } from "@/lib/scan-code";
import { toolTypeLabel, UNAVAILABLE_CONDITIONS } from "@/lib/tools/folders";
import { locationHref, locationKindLabel } from "@/lib/locations";

type ToolGroupEntry = { id: string; name: string; folder: string; tools: { id: string; assetTag: string | null }[] };

// Look up a scanned code: a tool (asset tag or id), a tool location (LOC-0001) or inventory stock
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.teamId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const teamId = session.user.teamId;

  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "Missing code" }, { status: 400 });

  const found = await resolveScanCode(teamId, code);

  // A location: the tools that live there, by tool group (A–Z, then by asset tag). A toolbox (or a
  // tote with sections) also lists what lives in each of its drawers, in order.
  if (found.kind === "location") {
    const loc = found.location;
    const drawers = loc.containerId === loc.id
      ? await prisma.toolLocation.findMany({
          where:   { teamId, parentId: loc.id },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select:  { id: true, name: true, code: true },
        })
      : [];
    const places: { id: string; name: string | null; code: string }[] = [{ id: loc.id, name: null, code: loc.code }, ...drawers];
    const tools = await prisma.tool.findMany({
      where:   { teamId, retired: false, homeLocationId: { in: places.map((p) => p.id) } },
      select:  { id: true, assetTag: true, homeLocationId: true, group: { select: { id: true, name: true, toolType: true } } },
      orderBy: [{ group: { name: "asc" } }, { assetTag: "asc" }],
    });
    const sections = places.map((p) => {
      const groups = new Map<string, ToolGroupEntry>();
      for (const t of tools) {
        if (t.homeLocationId !== p.id) continue;
        const g = groups.get(t.group.id) ?? { id: t.group.id, name: t.group.name, folder: toolTypeLabel(t.group.toolType), tools: [] };
        g.tools.push({ id: t.id, assetTag: t.assetTag });
        groups.set(t.group.id, g);
      }
      return { ...p, groups: [...groups.values()] };
    });
    return NextResponse.json({
      kind: "location",
      id: loc.id,
      name: loc.name,
      code: loc.code,
      kindLabel: locationKindLabel(loc.kind),
      travels: loc.travels,
      href: locationHref({ id: loc.containerId, travels: loc.travels }, loc.id),
      // The place itself (unnamed) when tools live there directly or it has no drawers, then each drawer
      sections: sections.filter((s, i) => i > 0 || s.groups.length > 0 || sections.length === 1),
    });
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
      home: { select: { id: true, travels: true, parent: { select: { id: true, travels: true } } } },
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
    // Where it lives, when that's one of the team's locations (a drawer: its toolbox's page)
    homeHref: tool.home ? locationHref(tool.home.parent ?? tool.home, tool.home.id) : null,
    available: tool.checkouts.length === 0 && !UNAVAILABLE_CONDITIONS.includes(tool.condition),
    checkouts: tool.checkouts,
  });
}
