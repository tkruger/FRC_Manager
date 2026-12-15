// The packing checklist as data, for the PDF (the home-screen app on an iPhone can't print a page,
// so it opens the PDF instead). The same checklist the pages print: blank for the plan, or ticked
// for a packing session. Server-only.

import type { Prisma, PrismaClient } from "@/generated/prisma";
import { computePacking, packItemTitle } from "@/lib/packing";
import { loadPackingPlan, planEntries } from "@/lib/packing-server";
import { buildChecklist, type Checklist } from "@/components/packing/PackChecklist";
import { PATH_SEP } from "@/lib/locations";
import { calendarDayKey } from "@/lib/notify/time";

type Db = PrismaClient | Prisma.TransactionClient;

export interface ChecklistDoc {
  title: string;
  subtitle: string;
  checklist: Checklist;
  /** Tick what's packed (a packing session) */
  showState: boolean;
  /** Packed but not on the plan */
  extras: string[];
  /** For the file name: "packing-checklist-week-1-event" */
  slug: string;
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** The blank checklist (no session), or a packing session's; null when the session isn't the team's */
export async function loadChecklistDoc(db: Db, teamId: string, sessionId: string | null): Promise<ChecklistDoc | null> {
  const pack = sessionId
    ? await db.packSession.findFirst({
        where:  { id: sessionId, teamId },
        select: {
          id: true, finishedAt: true,
          competition: { select: { name: true, startDate: true, location: true } },
          entries: {
            orderBy: { packedAt: "asc" },
            select: {
              id: true, itemId: true, toolId: true, count: true, locationId: true,
              tool: { select: { groupId: true, assetTag: true, group: { select: { name: true } } } },
            },
          },
        },
      })
    : null;
  if (sessionId && !pack) return null;

  const plan = await loadPackingPlan(db, teamId, pack);
  const result = computePacking(plan.locations, plan.lines, plan.tools, pack ? planEntries(pack.entries) : []);
  const checklist = buildChecklist(
    plan.locations,
    plan.lines.map((l) => ({ id: l.id, kind: l.kind, locationId: l.locationId, quantity: l.quantity, title: packItemTitle(l), notes: l.notes })),
    plan.tools.map((t) => ({ id: t.id, groupId: t.groupId, homeLocationId: t.homeLocationId, name: t.group.name, assetTag: t.assetTag })),
    result,
    pack?.entries ?? [],
  );

  if (!pack) {
    return { title: "Packing checklist", subtitle: "What goes to every competition", checklist, showState: false, extras: [], slug: "packing-checklist" };
  }

  const byId = new Map(plan.locations.map((l) => [l.id, l]));
  const pathOf = (id: string) => {
    const l = byId.get(id);
    if (!l) return "a place that's gone";
    const p = l.parentId ? byId.get(l.parentId) : null;
    return p ? `${p.name}${PATH_SEP}${l.name}` : l.name;
  };
  const extras = pack.entries
    .filter((e) => result.entries.get(e.id)?.kind === "extra")
    .map((e) => {
      const tool = e.tool ? `${e.tool.group.name}${e.tool.assetTag ? ` ${e.tool.assetTag}` : ""}` : "Tool";
      return `${tool}${e.locationId ? ` (in ${pathOf(e.locationId)})` : ""}`;
    });
  const when = new Date(`${calendarDayKey(pack.competition.startDate)}T12:00:00Z`)
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const subtitle = [when, pack.competition.location, `${result.packed} of ${result.needed} packed`, pack.finishedAt && "finished"]
    .filter(Boolean).join(" · ");
  return {
    title: `Packing for ${pack.competition.name}`,
    subtitle,
    checklist,
    showState: true,
    extras,
    slug: `packing-checklist-${slugify(pack.competition.name)}`,
  };
}
