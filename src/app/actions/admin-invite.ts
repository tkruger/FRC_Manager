"use server";

// Accepting an invite to be a super admin without a team (lib/admin-invites.ts). Sending and
// cancelling them is in admin.ts.

import { z } from "zod";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth, signIn } from "@/lib/auth";
import { TERMS_REQUIRED } from "@/components/legal/TermsCheckbox";
import { claimAdminInvite, findAdminInvite } from "@/lib/admin-invites";
import { sendVerificationEmail } from "@/lib/notify/auth-emails";
import { fullNameSchema } from "@/lib/names";
import { issueMessage } from "@/lib/validation";
import { plainArgs } from "@/lib/action-args";
import { rateLimit, TOO_MANY } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";

type Result = { success: true } | { success: false; error: string };
const GONE: Result = { success: false, error: "This invite was already used, cancelled, or has expired. Ask for a new one." };

const Schema = z.object({
  acceptTerms: z.literal(true, { message: TERMS_REQUIRED }),
  name:     fullNameSchema,
  password: z.string().min(8, "Password must be at least 8 characters.").max(200, "That password is too long."),
});

/** New to FRC Manager: an account with no team and no roles, and the super admin switch on */
export async function acceptAdminInviteWithNewAccountAction(token: string, input: unknown): Promise<Result> {
  plainArgs(token);
  if (!await rateLimit(`admin-invite:ip:${await clientIp()}`, 10, 60 * 60)) return { success: false, error: TOO_MANY };
  const invite = await findAdminInvite(token);
  if (!invite) return GONE;
  const parsed = Schema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error) };
  const { name, password } = parsed.data;
  const { email } = invite;

  if (await prisma.user.count({ where: { email: { equals: email, mode: "insensitive" } } })) {
    return { success: false, error: "There's already an account with that email. Sign in, then open the invite again." };
  }

  const hashed = await bcrypt.hash(password, 12);
  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    if (!await claimAdminInvite(tx, invite.id)) return null;
    return tx.user.create({
      select: { id: true },
      data: {
        name, email, password: hashed, isSuperAdmin: true, status: "ACTIVE", approvedAt: now, termsAcceptedAt: now,
        // When it was emailed, nobody else saw the link: opening it proves the address is theirs
        emailVerified: invite.emailSent ? now : null,
        registrationNote: "Joined with a super admin invite",
      },
    });
  });
  if (!created) return GONE;
  if (!invite.emailSent) after(() => sendVerificationEmail(created.id).then(() => undefined));
  revalidatePath("/settings/admin");

  try {
    await signIn("credentials", { email, password, redirect: false });
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
    return { success: false, error: "Your account is ready. Sign in to continue." };
  }
  return { success: true };
}

/** Signed in with the invited address (say, with Google). Someone on a team stays on it. */
export async function acceptAdminInviteAsCurrentUserAction(token: string, acceptTerms = false): Promise<Result> {
  plainArgs(token, acceptTerms);
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: "Sign in first." };
  const invite = await findAdminInvite(token);
  if (!invite) return GONE;

  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, email: true, teamId: true, status: true, termsAcceptedAt: true } });
  if (!me) return { success: false, error: "Account not found." };
  if (me.email.toLowerCase() !== invite.email) return { success: false, error: `This invite is for ${invite.email}. Sign in with that address to accept it.` };
  if (me.status !== "ACTIVE" && !(me.status === "PENDING" && !me.teamId)) {
    return { success: false, error: "Your account is waiting to join a team. Cancel that request first, then open this invite again." };
  }
  if (!me.termsAcceptedAt && !acceptTerms) return { success: false, error: TERMS_REQUIRED };

  const now = new Date();
  const done = await prisma.$transaction(async (tx) => {
    if (!await claimAdminInvite(tx, invite.id)) return false;
    await tx.user.update({
      where: { id: me.id },
      data:  {
        isSuperAdmin: true,
        ...(me.status === "ACTIVE" ? {} : { status: "ACTIVE", approvedAt: now }),
        ...(me.termsAcceptedAt ? {} : { termsAcceptedAt: now }),
      },
    });
    return true;
  });
  if (!done) return GONE;
  revalidatePath("/", "layout");
  return { success: true };
}
