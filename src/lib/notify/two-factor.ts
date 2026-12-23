// Reminders to turn on two-factor, from the hourly job: every day for Mentors and Head Mentors until it's
// on or their time is up, every week for others who can see the whole team. In the app and by push; mentors
// also get an email now and then, and one when the time is up. (Super admins must set it up right away.)
// Server-only.

import { prisma } from "@/lib/prisma";
import { daysLeft, LOCK_SELECT, mustSetUpNow, syncTwoFactorDeadlines, TWO_FACTOR_ADVISED_ROLES, TWO_FACTOR_REQUIRED_ROLES, twoFactorRule } from "@/lib/security/two-factor-rules";
import { claimOnce } from "./claim";
import { notifyUsers } from "./deliver";
import { sendTwoFactorDueEmail } from "./auth-emails";
import { DAILY_DIGEST_HOUR, FALLBACK_TIMEZONE, inQuietHours, isValidTimezone, localParts } from "./time";

const DAY = 86_400_000;
/** Days left on which the daily reminder is emailed too */
const EMAIL_AT = [45, 30, 14, 7, 3, 1];
const GUIDE = "/two-factor-guide";

export async function remindTwoFactor(now = new Date()): Promise<number> {
  await syncTwoFactorDeadlines(now);
  const users = await prisma.user.findMany({
    where: {
      status: "ACTIVE", deletedAt: null,
      isSuperAdmin: false, team: { status: "ACTIVE" },
      roles: { some: { role: { in: [...TWO_FACTOR_REQUIRED_ROLES, ...TWO_FACTOR_ADVISED_ROLES] } } },
      OR: [{ twoFactor: null }, { twoFactor: { enabledAt: null } }],
    },
    select: { id: true, ...LOCK_SELECT, timezone: true, quietHoursStart: true, quietHoursEnd: true, team: { select: { timezone: true } } },
  });

  let sent = 0;
  for (const u of users) {
    try {
      if (mustSetUpNow(u, now)) {
        // Once each time their time runs out
        if (await claimOnce(`2fa-up:${u.id}:${u.twoFactorDueAt!.toISOString()}`)) { await sendTwoFactorDueEmail(u.id, 0); sent++; }
        continue;
      }
      const local = localParts(now, [u.timezone, u.team?.timezone].find(isValidTimezone) ?? FALLBACK_TIMEZONE);
      if (local.hour < DAILY_DIGEST_HOUR || inQuietHours(local.hour, u.quietHoursStart, u.quietHoursEnd)) continue;

      if (twoFactorRule(u.roles.map((r) => r.role), u.isSuperAdmin) === "required" && u.twoFactorDueAt) {
        if (!await claimOnce(`2fa:${u.id}:${local.dateKey}`)) continue;
        const days = daysLeft(u.twoFactorDueAt, now);
        await notifyUsers([u.id], {
          topic: "account", type: "TWO_FACTOR", tag: "two-factor", url: GUIDE,
          title: `Set up two-factor: ${days} day${days === 1 ? "" : "s"} left`,
          body:  "Mentors need it to protect students' information. When the time is up, you can't use the app until it's on. It takes about 3 minutes.",
        });
        if (EMAIL_AT.includes(days)) await sendTwoFactorDueEmail(u.id, days);
      } else {
        const week = Math.floor(Date.parse(local.dateKey) / DAY / 7);
        if (!await claimOnce(`2fa:${u.id}:week-${week}`)) continue;
        await notifyUsers([u.id], {
          topic: "account", type: "TWO_FACTOR", tag: "two-factor", url: GUIDE,
          title: "Please turn on two-factor",
          body:  "You can see everyone on the team, so your account needs extra protection. It takes about 3 minutes.",
        });
      }
      sent++;
    } catch (e) {
      console.error("[two-factor] reminder", u.id, e);
    }
  }
  return sent;
}
