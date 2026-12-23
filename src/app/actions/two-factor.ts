"use server";

// Two-factor authentication: giving the code when signing in, and turning it on and off (Profile).

import bcrypt from "bcryptjs";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth, mustSetUpTwoFactor, pendingTwoFactor } from "@/lib/auth";
import { plainArgs } from "@/lib/action-args";
import { rateLimit, TOO_MANY } from "@/lib/security/rate-limit";
import { seal } from "@/lib/security/secret-box";
import { newTotpSecret, totpUri } from "@/lib/security/totp";
import { checkCode, clearAttempts, givePass, isTwoFactorOn, markFresh, newBackupCodes, removeTwoFactor } from "@/lib/security/two-factor";
import { giveExtraDays, LOCK_SELECT, mustSetUpNow } from "@/lib/security/two-factor-rules";
import { sendTwoFactorEmail } from "@/lib/notify/auth-emails";

type Fail = { success: false; error: string };
type Result<T = object> = ({ success: true } & T) | Fail;
const SIGN_IN: Fail = { success: false, error: "Sign in first." };

const myId = async () => (await auth())?.user?.id ?? null;
/** Turning it on is also open to someone who can't do anything else until they have */
const mySetupId = async () => (await myId()) ?? (await mustSetUpTwoFactor());

/** The second step of signing in */
export async function finishSignInAction(code: string, trust: boolean): Promise<Result> {
  plainArgs(code, trust);
  const userId = await pendingTwoFactor();
  if (!userId) return (await myId()) ? { success: true } : SIGN_IN;
  const r = await checkCode(userId, String(code));
  if (!r.ok) return { success: false, error: r.error };
  await givePass(userId, trust === true);
  if (r.backup) after(() => sendTwoFactorEmail(userId, "backup"));
  return { success: true };
}

/** Turning it on, step 1: a key for the authenticator app. Nothing changes until a code from it is given. */
export async function startTwoFactorAction(password: string): Promise<Result<{ uri: string; key: string }>> {
  plainArgs(password);
  const userId = await mySetupId();
  if (!userId) return SIGN_IN;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, password: true, twoFactor: { select: { enabledAt: true } } } });
  if (!user) return SIGN_IN;
  if (user.twoFactor?.enabledAt) return { success: false, error: "Two-factor is already on." };
  if (user.password) {
    if (!await rateLimit(`pwchange:user:${userId}`, 5, 15 * 60)) return { success: false, error: TOO_MANY };
    if (!await bcrypt.compare(String(password).slice(0, 200), user.password)) return { success: false, error: "Your password isn't right." };
  }
  const key = newTotpSecret();
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId, enabledAt: null } }),
    prisma.twoFactor.create({ data: { userId, secretEnc: seal(key) } }),
  ]);
  return { success: true, uri: totpUri(key, user.email), key: key.match(/.{4}/g)!.join(" ") };
}

/** Step 2: the first code. Turns it on; other signed-in devices are asked for a code. */
export async function enableTwoFactorAction(code: string): Promise<Result<{ codes: string[] }>> {
  plainArgs(code);
  const userId = await mySetupId();
  if (!userId) return SIGN_IN;
  const r = await checkCode(userId, String(code), true);
  if (!r.ok) return { success: false, error: r.error };
  // This browser's pass and the backup codes first, so turning it on can't leave them locked out
  const codes = await newBackupCodes(userId);
  await givePass(userId, false);
  await prisma.twoFactor.update({ where: { userId }, data: { enabledAt: new Date() } });
  after(() => sendTwoFactorEmail(userId, "on"));
  revalidatePath("/settings/profile");
  return { success: true, codes };
}

export async function disableTwoFactorAction(code: string): Promise<Result> {
  plainArgs(code);
  const userId = await myId();
  if (!userId) return SIGN_IN;
  const r = await checkCode(userId, String(code));
  if (!r.ok) return { success: false, error: r.error };
  await giveExtraDays(userId);
  await removeTwoFactor(userId);
  after(() => sendTwoFactorEmail(userId, "off"));
  revalidatePath("/settings/profile");
  return { success: true };
}

export async function replaceBackupCodesAction(code: string): Promise<Result<{ codes: string[] }>> {
  plainArgs(code);
  const userId = await myId();
  if (!userId) return SIGN_IN;
  const r = await checkCode(userId, String(code));
  if (!r.ok) return { success: false, error: r.error };
  const codes = await newBackupCodes(userId);
  revalidatePath("/settings/profile");
  return { success: true, codes };
}

/** A fresh code, before something sensitive (Download team data) */
export async function confirmItsMeAction(code: string): Promise<Result> {
  plainArgs(code);
  const userId = await myId();
  if (!userId) return SIGN_IN;
  const r = await checkCode(userId, String(code));
  if (!r.ok) return { success: false, error: r.error };
  await markFresh(userId);
  if (r.backup) after(() => sendTwoFactorEmail(userId, "backup"));
  return { success: true };
}

// ── Lost phone and backup codes ────────────────────────────────────────────

/** Turn it off for someone else, and sign them out everywhere */
async function resetFor(userId: string, by: string) {
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  await giveExtraDays(userId);
  await removeTwoFactor(userId);
  await clearAttempts(userId);
  console.info(`[two-factor] reset for user ${userId} by ${by}`);
  after(() => sendTwoFactorEmail(userId, "reset"));
}

/** Head Mentors, for anyone else on their team, other Head Mentors too. A super admin's needs a super admin. */
export async function resetMemberTwoFactorAction(userId: string): Promise<Result> {
  plainArgs(userId);
  const session = await auth();
  if (!session?.user?.teamId || !session.user.roles.includes("HEAD_MENTOR")) return { success: false, error: "Only Head Mentors can reset two-factor." };
  if (userId === session.user.id) return { success: false, error: "Turn off your own in Profile." };
  const target = await prisma.user.findFirst({
    where:  { id: String(userId), teamId: session.user.teamId, deletedAt: null },
    select: { isSuperAdmin: true },
  });
  if (!target) return { success: false, error: "Member not found." };
  if (target.isSuperAdmin) return { success: false, error: "Only another super admin can reset a super admin's two-factor." };
  if (!await isTwoFactorOn(userId)) return { success: false, error: "They don't have two-factor on." };
  await resetFor(userId, session.user.id);
  revalidatePath("/settings/members");
  return { success: true };
}

/** Super admins, for anyone, by email */
export async function resetTwoFactorByEmailAction(email: string): Promise<Result<{ message: string }>> {
  plainArgs(email);
  const session = await auth();
  if (!session?.user?.isSuperAdmin) return { success: false, error: "Only super admins can do this." };
  const user = await prisma.user.findFirst({
    where:  { email: { equals: String(email).trim(), mode: "insensitive" }, deletedAt: null },
    select: { id: true, name: true, twoFactor: { select: { enabledAt: true } } },
  });
  if (!user) return { success: false, error: "No FRC Manager account uses that email." };
  if (user.id === session.user.id) return { success: false, error: "Turn off your own in Profile." };
  if (!user.twoFactor?.enabledAt) return { success: false, error: `${user.name} doesn't have two-factor on.` };
  await resetFor(user.id, session.user.id);
  return { success: true, message: `Two-factor is off for ${user.name}, and they've been signed out everywhere.` };
}

// ── More time to set it up ─────────────────────────────────────────────────

/** 5 more days for a mentor whose time ran out: another Head Mentor on their team, or a super admin */
export async function giveMoreTimeAction(userId: string): Promise<Result> {
  plainArgs(userId);
  const session = await auth();
  const isAdmin = !!session?.user?.isSuperAdmin;
  const isHead = !!session?.user?.teamId && session.user.roles.includes("HEAD_MENTOR");
  if (!session || (!isAdmin && !isHead)) return { success: false, error: "Only Head Mentors can give more time." };
  if (userId === session.user.id) return { success: false, error: "Someone else has to give you more time." };
  const target = await prisma.user.findFirst({
    where:  { id: String(userId), status: "ACTIVE", deletedAt: null, ...(!isAdmin && { teamId: session.user.teamId }) },
    select: LOCK_SELECT,
  });
  if (!target) return { success: false, error: "Member not found." };
  if (target.isSuperAdmin) return { success: false, error: "Super admins have to set up two-factor right away." };
  if (!mustSetUpNow(target)) return { success: false, error: "They don't need more time right now." };
  await giveExtraDays(userId);
  console.info(`[two-factor] more time for user ${userId} from ${session.user.id}`);
  revalidatePath("/settings/members");
  revalidatePath("/settings/admin");
  return { success: true };
}
