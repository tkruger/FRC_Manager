// Two-factor authentication: who has it on, whether this browser has given a code, and checking codes.
// Server-only.
//
// Giving a code leaves a "pass": a random token in an httpOnly cookie, its hash in TwoFactorPass. The jwt
// callback in lib/auth.ts asks needsCode() on every request, so it applies to every way of signing in.
//   not trusted: good for the sign-in it was given for (at most two weeks)
//   trusted:     good for any sign-in on this browser for 30 days
// Changing the password or signing out everywhere ends every pass.

import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { open } from "@/lib/security/secret-box";
import { matchTotp, toBase32 } from "@/lib/security/totp";
import { clearRateLimit, rateLimitAll } from "@/lib/security/rate-limit";

const DAY = 86_400_000;
const TRUSTED_DAYS = 30;
const SESSION_DAYS = 14;
/** How long a code counts as fresh for Download team data */
const FRESH_MS = 10 * 60_000;
export const BACKUP_CODES = 10;

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
// One per person, so two people can both trust a shared computer
const cookieName = (userId: string) => `frc-2fa-${userId}`;

async function currentPass(userId: string) {
  const token = (await cookies()).get(cookieName(userId))?.value;
  if (!token) return null;
  return prisma.twoFactorPass.findFirst({ where: { tokenHash: hash(token), userId, expiresAt: { gt: new Date() } } });
}

/** For someone with two-factor on: does this sign-in (started at `signedInAt`) still have to give a code? */
export async function needsCode(userId: string, signedInAt: number): Promise<boolean> {
  const pass = await currentPass(userId);
  return !pass || (!pass.trusted && pass.passedAt.getTime() < signedInAt);
}

/** Remember that a code was given on this browser. Only from a server action (it sets a cookie). */
export async function givePass(userId: string, trusted: boolean): Promise<void> {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const days = trusted ? TRUSTED_DAYS : SESSION_DAYS;
  const old = await currentPass(userId);
  await prisma.twoFactorPass.create({
    data: { userId, tokenHash: hash(token), trusted, passedAt: now, confirmedAt: now, expiresAt: new Date(now.getTime() + days * DAY) },
  });
  if (old) await prisma.twoFactorPass.deleteMany({ where: { id: old.id } });
  (await cookies()).set(cookieName(userId), token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: days * 86_400,
  });
}

/** After a password change: every other browser gives a code again; this one, just signed back in, doesn't */
export async function keepOnlyThisPass(userId: string): Promise<void> {
  const pass = await currentPass(userId);
  await prisma.twoFactorPass.deleteMany({ where: { userId, ...(pass && { id: { not: pass.id } }) } });
  if (pass) await prisma.twoFactorPass.updateMany({ where: { id: pass.id }, data: { passedAt: new Date() } });
}

export const isTwoFactorOn = async (userId: string) =>
  !!(await prisma.twoFactor.findUnique({ where: { userId }, select: { enabledAt: true } }))?.enabledAt;

/** They have two-factor on and haven't given a code in the last few minutes */
export async function needsFreshCode(userId: string): Promise<boolean> {
  if (!await isTwoFactorOn(userId)) return false;
  const pass = await currentPass(userId);
  return !pass || pass.confirmedAt.getTime() < Date.now() - FRESH_MS;
}

export async function markFresh(userId: string): Promise<void> {
  const pass = await currentPass(userId);
  if (pass) await prisma.twoFactorPass.updateMany({ where: { id: pass.id }, data: { confirmedAt: new Date() } });
}

const attemptKeys = (userId: string) => [`2fa:user:${userId}`, `2fa:day:${userId}`];
/** After a reset: too many wrong codes before it don't hold up setting it up again */
export const clearAttempts = (userId: string) => Promise.all(attemptKeys(userId).map(clearRateLimit));

export type CodeCheck = { ok: true; backup: boolean } | { ok: false; error: string };

/**
 * Check a code from the app, or a backup code. Each works once: the time step of an app code is
 * remembered, and a backup code is deleted. `setup`: the first code, before two-factor is on.
 */
export async function checkCode(userId: string, input: string, setup = false): Promise<CodeCheck> {
  const keys = attemptKeys(userId);
  if (!await rateLimitAll([[keys[0], 10, 15 * 60], [keys[1], 50, 24 * 60 * 60]])) {
    return { ok: false, error: "Too many attempts. Please wait a while and try again." };
  }
  const tf = await prisma.twoFactor.findUnique({ where: { userId } });
  if (!tf || !!tf.enabledAt === setup) return { ok: false, error: "Two-factor changed somewhere else. Reload the page." };

  const text = input.replace(/[\s-]/g, "").toUpperCase();
  let ok = false, backup = false;
  if (/^\d{6}$/.test(text)) {
    const secret = open(tf.secretEnc);
    if (!secret) return { ok: false, error: "App codes aren't working right now. Use a backup code, or ask for a reset." };
    const step = matchTotp(secret, text);
    // Only ever forward, in one statement: two requests with the same code can't both pass
    ok = step !== null && (await prisma.twoFactor.updateMany({ where: { userId, lastStep: { lt: step } }, data: { lastStep: step } })).count === 1;
  } else if (!setup && /^[A-Z2-7]{12}$/.test(text)) {
    ok = backup = (await prisma.twoFactorBackupCode.deleteMany({ where: { userId, codeHash: hash(text) } })).count === 1;
  }
  if (!ok) return { ok: false, error: "That code isn't right, or was already used. Wait for a new one and try again." };
  await Promise.all(keys.map(clearRateLimit));
  return { ok: true, backup };
}

/** Replace the backup codes. They're shown once; only their hashes are kept (60 random bits each). */
export async function newBackupCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: BACKUP_CODES }, () => toBase32(crypto.randomBytes(8)).slice(0, 12));
  await prisma.$transaction([
    prisma.twoFactorBackupCode.deleteMany({ where: { userId } }),
    prisma.twoFactorBackupCode.createMany({ data: codes.map((c) => ({ userId, codeHash: hash(c) })) }),
  ]);
  return codes.map((c) => c.match(/.{4}/g)!.join("-"));
}

/** Turn it off and forget everything about it */
export async function removeTwoFactor(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.twoFactorPass.deleteMany({ where: { userId } }),
    prisma.twoFactorBackupCode.deleteMany({ where: { userId } }),
    prisma.twoFactor.deleteMany({ where: { userId } }),
  ]);
}

export async function pruneTwoFactorPasses(): Promise<void> {
  await prisma.twoFactorPass.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
