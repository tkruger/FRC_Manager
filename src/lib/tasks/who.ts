// Whose tasks the Tasks pages show:
//   (nothing)        mine (the default)
//   ?mine=0          the whole team's
//   ?who=<userId>    one person's (Scrum view's picker)
//   ?who=sub:<TEAM>  one sub-team's (Scrum view's picker)
// `who` wins over `mine`.

import type { Prisma, SubTeam } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { ownerWhere } from "@/lib/projects-server";
import { SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";

const SUB_TEAMS = new Set<string>(SUBTEAM_OPTIONS.map((o) => o.value));

export type TaskWho =
  | { kind: "me" }
  | { kind: "all" }
  | { kind: "person"; id: string }
  | { kind: "subTeam"; subTeam: SubTeam };

export function parseWho(mine: string | undefined, who: string | undefined): TaskWho {
  if (who?.startsWith("sub:")) {
    const s = who.slice(4);
    if (SUB_TEAMS.has(s)) return { kind: "subTeam", subTeam: s as SubTeam };
  } else if (who && /^[\w-]{1,64}$/.test(who)) {
    return { kind: "person", id: who };
  }
  return mine === "0" ? { kind: "all" } : { kind: "me" };
}

/** The tasks it shows (`me` is the signed-in person) */
export function whoTaskWhere(w: TaskWho, me: string): Prisma.TaskWhereInput {
  switch (w.kind) {
    case "me":      return { assignees: { some: { id: me } } };
    case "person":  return { assignees: { some: { id: w.id } } };
    case "subTeam": return { subTeam: w.subTeam };
    case "all":     return {};
  }
}

/** The people in the Scrum view's picker: the team's active members who can have tasks */
export function scrumPeople(teamId: string) {
  return prisma.user.findMany({ where: ownerWhere(teamId), select: { id: true, name: true }, orderBy: { name: "asc" } });
}
