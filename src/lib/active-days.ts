// Who opened the app on which days (UserActiveDay) — only that they did, never what they looked at.
// The change history shows who changed things; this also counts people who mostly read, like parents
// checking the calendar. Server-only.

import { after } from "next/server";
import { prisma } from "@/lib/prisma";

const KEEP_DAYS = 400;

/** Already noted by this server instance, so a busy day is one write per person, not one per page */
let noted = new Set<string>();
let notedDay = "";

/** Note that this person used the app today. After the response, best effort. */
export function noteActiveToday(userId: string, teamId: string): void {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== notedDay) { noted = new Set(); notedDay = day; }
  if (noted.has(userId)) return;
  noted.add(userId);
  after(async () => {
    try {
      await prisma.$executeRaw`
        INSERT INTO "UserActiveDay" ("userId", "teamId", "day") VALUES (${userId}, ${teamId}, ${day}::date)
        ON CONFLICT DO NOTHING`;
    } catch (e) {
      noted.delete(userId);
      console.warn("[active-days]", e instanceof Error ? e.message : e);
    }
  });
}

/** The hourly job: days long past go */
export async function pruneActiveDays(): Promise<number> {
  return prisma.$executeRaw`DELETE FROM "UserActiveDay" WHERE "day" < current_date - ${KEEP_DAYS}::int`;
}
