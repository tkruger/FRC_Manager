// Team statistics for super admins (Settings → Team approvals → Team statistics): how many records
// each team has and how much it uses the app. Counts only — never a team's own data. Server-only;
// callers check for a super admin first.

import { prisma } from "@/lib/prisma";
import { AREAS, PERIODS, RECORD_TYPES, type Area, type Period, type RecordKey, type StatsData, type TeamStats } from "@/lib/platform-stats-types";

const DAY = 86_400_000;

/**
 * Everything someone did, as (team, person, at, area). Most comes from the change history (orders,
 * tasks, projects, meetings, members, expenses, broadcasts, the budget — kept for a year); the rest from
 * records the history doesn't cover. Changes made by the app itself have no person and aren't counted.
 * Tools and inventory don't say who added them: many added in the same minute count once.
 */
const EVENTS = `
  SELECT "teamId" team, "actorId" person, "createdAt" at, "entityType" area FROM "ChangeLog" WHERE "actorId" IS NOT NULL
  UNION ALL SELECT t."teamId", c."userId", c."checkedOutAt", 'tool' FROM "ToolCheckout" c JOIN "Tool" t ON t.id = c."toolId"
  UNION ALL SELECT t."teamId", c."userId", c."returnedAt", 'tool' FROM "ToolCheckout" c JOIN "Tool" t ON t.id = c."toolId" WHERE c."returnedAt" IS NOT NULL
  UNION ALL (SELECT DISTINCT "teamId", NULL::text, date_trunc('minute', "createdAt"), 'tool' FROM "Tool")
  UNION ALL (SELECT DISTINCT s."teamId", NULL::text, date_trunc('minute', i."createdAt"), 'inventory' FROM "BaseInventoryItem" i JOIN "Season" s ON s.id = i."seasonId")
  UNION ALL SELECT s."teamId", NULL::text, u."dateAdded", 'inventory' FROM "InUseInventoryItem" u JOIN "BaseInventoryItem" i ON i.id = u."baseItemId" JOIN "Season" s ON s.id = i."seasonId"
  UNION ALL SELECT p."teamId", e."packedById", e."packedAt", 'packing' FROM "PackEntry" e JOIN "PackSession" p ON p.id = e."sessionId"
  UNION ALL SELECT u."teamId", i."reportedById", i."createdAt", 'safety' FROM "SafetyIncident" i JOIN "User" u ON u.id = i."reportedById"
  UNION ALL SELECT s."teamId", c."authorId", c."createdAt", 'order' FROM "OrderComment" c JOIN "PurchaseRequest" r ON r.id = c."requestId" JOIN "Season" s ON s.id = r."seasonId"
  UNION ALL SELECT s."teamId", v."userId", v."respondedAt", 'volunteer' FROM "MeetingVolunteer" v JOIN "Meeting" m ON m.id = v."meetingId" JOIN "Season" s ON s.id = m."seasonId" WHERE v."respondedAt" IS NOT NULL`;

const direct = (table: string, where = "") => `SELECT "teamId" team, count(*)::int n FROM "${table}" ${where} GROUP BY 1`;
const season = (table: string) => `SELECT s."teamId" team, count(*)::int n FROM "${table}" x JOIN "Season" s ON s.id = x."seasonId" GROUP BY 1`;
const budget = (table: string) => `SELECT s."teamId" team, count(*)::int n FROM "${table}" x JOIN "Budget" b ON b.id = x."budgetId" JOIN "Season" s ON s.id = b."seasonId" GROUP BY 1`;
const person = (table: string, col: string) => `SELECT u."teamId" team, count(*)::int n FROM "${table}" x JOIN "User" u ON u.id = x."${col}" WHERE u."teamId" IS NOT NULL GROUP BY 1`;

/** How each record type is counted */
const COUNTS: Record<RecordKey, string> = {
  seasons:      direct("Season"),
  robots:       season("Robot"),
  competitions: season("CompetitionEvent"),
  meetings:     season("Meeting"),
  tasks:        season("Task"),
  projects:     season("Project"),
  toolGroups:   direct("ToolGroup"),
  tools:        direct("Tool"),
  checkouts:    `SELECT t."teamId" team, count(*)::int n FROM "ToolCheckout" c JOIN "Tool" t ON t.id = c."toolId" GROUP BY 1`,
  locations:    direct("ToolLocation"),
  packLines:    direct("PackListItem", `WHERE "archivedAt" IS NULL`),
  packSessions: direct("PackSession"),
  inventory:    season("BaseInventoryItem"),
  orders:       season("PurchaseRequest"),
  orderItems:   `SELECT s."teamId" team, count(*)::int n FROM "PurchaseLineItem" x JOIN "PurchaseRequest" r ON r.id = x."requestId" JOIN "Season" s ON s.id = r."seasonId" GROUP BY 1`,
  vendors:      direct("Vendor"),
  bomItems:     `SELECT s."teamId" team, count(*)::int n FROM "BomItem" x JOIN "Robot" r ON r.id = x."robotId" JOIN "Season" s ON s.id = r."seasonId" GROUP BY 1`,
  funding:      budget("FundingSource"),
  expenses:     budget("Expense"),
  claims:       direct("ExpenseClaim"),
  incidents:    person("SafetyIncident", "reportedById"),
  certs:        person("UserCertification", "userId"),
  templates:    person("SeasonTemplate", "createdById"),
  broadcasts:   direct("Broadcast"),
  photos:       direct("StoredPhoto"),
};

export const parsePeriod = (v: string | undefined): Period => PERIODS.find((p) => String(p) === v) ?? 30;

const key = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function loadPlatformStats(period: Period, now = new Date()): Promise<StatsData> {
  // Whole days (UTC), today included; the same length before that to compare with. As text: the
  // columns have no time zone (they hold UTC)
  const today = Date.parse(key(now.getTime()));
  const from = key(today - (period - 1) * DAY), before = key(today - (2 * period - 1) * DAY), until = key(today + DAY);

  const [teams, members, records, storage, days, prior, active, last, since] = await Promise.all([
    prisma.team.findMany({
      where:   { status: "ACTIVE" },
      orderBy: { teamNumber: "asc" },
      select:  { id: true, teamNumber: true, name: true, createdAt: true },
    }),
    prisma.user.groupBy({ by: ["teamId"], where: { status: "ACTIVE", deletedAt: null, teamId: { not: null } }, _count: { _all: true } }),
    prisma.$queryRawUnsafe<{ team: string; key: RecordKey; n: number }[]>(
      Object.entries(COUNTS).map(([k, sql]) => `SELECT team, '${k}' "key", n FROM (${sql}) q`).join(" UNION ALL "),
    ),
    prisma.$queryRaw<{ team: string; bytes: number }[]>`
      SELECT team, sum(size)::float8 bytes FROM (
        SELECT "teamId" team, "size" FROM "StoredPhoto" UNION ALL SELECT "teamId", "size" FROM "ExpenseReceipt") f GROUP BY 1`,
    prisma.$queryRawUnsafe<{ team: string; day: string; area: string; n: number }[]>(
      `SELECT team, to_char(at, 'YYYY-MM-DD') "day", area, count(*)::int n FROM (${EVENTS}) e
       WHERE at >= $1::timestamp AND at < $2::timestamp GROUP BY 1, 2, 3`, from, until),
    prisma.$queryRawUnsafe<{ team: string; n: number }[]>(
      `SELECT team, count(*)::int n FROM (${EVENTS}) e WHERE at >= $1::timestamp AND at < $2::timestamp GROUP BY 1`, before, from),
    // People who did something or opened the app (current members only)
    prisma.$queryRawUnsafe<{ team: string; cur: number; prior: number }[]>(
      `SELECT u."teamId" team, count(DISTINCT p.person) FILTER (WHERE p.at >= $2::timestamp)::int cur,
              count(DISTINCT p.person) FILTER (WHERE p.at < $2::timestamp)::int prior
       FROM (SELECT person, at FROM (${EVENTS}) e WHERE person IS NOT NULL
             UNION ALL SELECT "userId", "day"::timestamp FROM "UserActiveDay") p
       JOIN "User" u ON u.id = p.person AND u.status = 'ACTIVE' AND u."deletedAt" IS NULL AND u."teamId" IS NOT NULL
       WHERE p.at >= $1::timestamp AND p.at < $3::timestamp GROUP BY 1`, before, from, until),
    prisma.$queryRawUnsafe<{ team: string; last: string }[]>(
      `SELECT team, to_char(max(at), 'YYYY-MM-DD') "last"
       FROM (SELECT team, at FROM (${EVENTS}) e UNION ALL SELECT "teamId", "day"::timestamp FROM "UserActiveDay") a
       WHERE at < $1::timestamp GROUP BY 1`, until),
    prisma.userActiveDay.aggregate({ _min: { day: true } }),
  ]);

  const dayKeys = Array.from({ length: period }, (_, i) => key(today - (period - 1 - i) * DAY));
  const indexOf = new Map(dayKeys.map((d, i) => [d, i]));
  const known = new Set<string>(AREAS.map((a) => a.key));

  const out = new Map<string, TeamStats>(teams.map((t) => [t.id, {
    number: t.teamNumber, name: t.name, joined: t.createdAt.toISOString().slice(0, 10),
    members: 0, active: 0, activeBefore: 0, actions: 0, actionsBefore: 0, last: null, storageBytes: 0,
    days: dayKeys.map(() => 0),
    areas: Object.fromEntries(AREAS.map((a) => [a.key, 0])) as Record<Area, number>,
    records: Object.fromEntries(RECORD_TYPES.map((r) => [r.key, 0])) as Record<RecordKey, number>,
  }]));
  for (const m of members) { const t = out.get(m.teamId!); if (t) t.members = m._count._all; }
  for (const r of records) { const t = out.get(r.team); if (t) t.records[r.key] = r.n; }
  for (const r of storage) { const t = out.get(r.team); if (t) t.storageBytes = r.bytes; }
  for (const r of days) {
    const t = out.get(r.team), i = indexOf.get(r.day);
    if (!t || i === undefined) continue;
    t.days[i] += r.n;
    t.actions += r.n;
    t.areas[(known.has(r.area) ? r.area : "other") as Area] += r.n;
  }
  for (const r of prior) { const t = out.get(r.team); if (t) t.actionsBefore = r.n; }
  for (const r of active) { const t = out.get(r.team); if (t) { t.active = r.cur; t.activeBefore = r.prior; } }
  for (const r of last) { const t = out.get(r.team); if (t) t.last = r.last; }

  return { period, dayKeys, today: key(today), teams: [...out.values()], visitsSince: since._min.day?.toISOString().slice(0, 10) ?? null };
}
