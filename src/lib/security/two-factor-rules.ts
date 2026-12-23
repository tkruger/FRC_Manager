// Who must, and who should, have two-factor authentication on. Server-only.
//
//   super admins:            right away
//   Mentors, Head Mentors:   within 45 days (User.twoFactorDueAt). A Head Mentor or super admin can give 5 more.
//   advised:                 everyone else who can see the whole team's details
//
// Someone who must and is out of time can only open the page to set it up (/two-factor/setup).
// That's applied in the jwt callback in lib/auth.ts, so it covers every page, action and route.

import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma";

const DAY = 86_400_000;
export const TWO_FACTOR_DAYS = 45;
export const TWO_FACTOR_EXTRA_DAYS = 5;

export const TWO_FACTOR_REQUIRED_ROLES: Role[] = ["MENTOR", "HEAD_MENTOR"];
/** Team members, volunteers and Discord settings list everyone on the team with their contact details */
export const TWO_FACTOR_ADVISED_ROLES: Role[] = ["TEAM_LEADERSHIP", "VOLUNTEER_COORDINATOR", "INTEGRATION_ADMIN"];

export function twoFactorRule(roles: readonly string[], isSuperAdmin: boolean): "required" | "advised" | null {
  if (isSuperAdmin || roles.some((r) => (TWO_FACTOR_REQUIRED_ROLES as string[]).includes(r))) return "required";
  return roles.some((r) => (TWO_FACTOR_ADVISED_ROLES as string[]).includes(r)) ? "advised" : null;
}

export const daysLeft = (dueAt: Date, now = new Date()) => Math.max(0, Math.ceil((dueAt.getTime() - now.getTime()) / DAY));

/** What mustSetUpNow() needs to know about someone */
export const LOCK_SELECT = {
  isSuperAdmin: true, twoFactorDueAt: true, roles: { select: { role: true } }, twoFactor: { select: { enabledAt: true } },
} as const;

export interface LockInfo {
  isSuperAdmin: boolean;
  twoFactorDueAt: Date | null;
  roles: { role: Role }[];
  twoFactor: { enabledAt: Date | null } | null;
}

/** Must have it on, hasn't, and is out of time: they can set it up and nothing else */
export function mustSetUpNow(u: LockInfo, now = new Date()): boolean {
  if (u.twoFactor?.enabledAt) return false;
  if (u.isSuperAdmin) return true;
  return !!u.twoFactorDueAt && u.twoFactorDueAt <= now && twoFactorRule(u.roles.map((r) => r.role), false) === "required";
}

const REQUIRED = { roles: { some: { role: { in: TWO_FACTOR_REQUIRED_ROLES } } } };

/** Start the 45 days for anyone newly required, and forget them for anyone who no longer is (hourly job) */
export async function syncTwoFactorDeadlines(now = new Date()): Promise<void> {
  await prisma.user.updateMany({
    where: { ...REQUIRED, twoFactorDueAt: null, status: "ACTIVE", deletedAt: null, team: { status: "ACTIVE" } },
    data:  { twoFactorDueAt: new Date(now.getTime() + TWO_FACTOR_DAYS * DAY) },
  });
  await prisma.user.updateMany({ where: { NOT: REQUIRED, twoFactorDueAt: { not: null } }, data: { twoFactorDueAt: null } });
}

/** At least 5 days from now: when someone gives them more time, or after two-factor is reset or turned off */
export async function giveExtraDays(userId: string): Promise<void> {
  const until = new Date(Date.now() + TWO_FACTOR_EXTRA_DAYS * DAY);
  // No deadline yet (null) stays that way: the 45 days are still to start
  await prisma.user.updateMany({ where: { id: userId, twoFactorDueAt: { lt: until } }, data: { twoFactorDueAt: until } });
}

export type TwoFactorNudge = { kind: "required"; dueAt: Date; days: number } | { kind: "advised" } | null;

/** The strip at the top of the app, for someone who should have two-factor on and doesn't */
export async function twoFactorNudge(userId: string, roles: readonly string[], isSuperAdmin: boolean): Promise<TwoFactorNudge> {
  const kind = twoFactorRule(roles, isSuperAdmin);
  if (!kind) return null;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { twoFactorDueAt: true, twoFactor: { select: { enabledAt: true } } } });
  if (!u || u.twoFactor?.enabledAt) return null;
  if (kind === "advised") return { kind };
  let dueAt = u.twoFactorDueAt;
  if (!dueAt) {
    // The hourly job hasn't reached them yet
    dueAt = new Date(Date.now() + TWO_FACTOR_DAYS * DAY);
    await prisma.user.updateMany({ where: { id: userId, twoFactorDueAt: null }, data: { twoFactorDueAt: dueAt } });
  }
  return { kind, dueAt, days: daysLeft(dueAt) };
}
