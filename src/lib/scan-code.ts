// What a scanned barcode is: a tool (asset tag or id), a tool location (LOC-0001) or inventory stock
// (INV-0001). Server-only.

import { prisma } from "@/lib/prisma";

export type ScannedCode =
  /** name: the tool's group (Cordless drill) */
  | { kind: "tool"; tool: { id: string; name: string; assetTag: string | null; groupId: string } }
  | { kind: "location"; location: { id: string; name: string; code: string } }
  | { kind: "inventory"; item: { id: string; name: string; stockTag: string | null } }
  | { kind: "unknown" };

export async function resolveScanCode(teamId: string, raw: string): Promise<ScannedCode> {
  const code = raw.trim();
  if (!code) return { kind: "unknown" };

  const tool = await prisma.tool.findFirst({
    where:  { teamId, retired: false, OR: [{ assetTag: { equals: code, mode: "insensitive" } }, { id: code }] },
    select: { id: true, assetTag: true, group: { select: { id: true, name: true } } },
  });
  if (tool) return { kind: "tool", tool: { id: tool.id, name: tool.group.name, assetTag: tool.assetTag, groupId: tool.group.id } };

  const location = await prisma.toolLocation.findFirst({
    where:  { teamId, OR: [{ code: { equals: code, mode: "insensitive" } }, { id: code }] },
    select: { id: true, name: true, code: true },
  });
  if (location) return { kind: "location", location };

  const item = await prisma.baseInventoryItem.findFirst({
    where:  { season: { teamId }, OR: [{ stockTag: { equals: code, mode: "insensitive" } }, { id: code }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, stockTag: true },
  });
  if (item) return { kind: "inventory", item };

  return { kind: "unknown" };
}
