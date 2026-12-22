"use server";

// Inviting people to a team (by email, or a join link posted to Discord) and accepting
// an invite. Accepting makes the person an approved member with the invite's roles.

import { TERMS_REQUIRED } from "@/components/legal/TermsCheckbox";
import { z } from "zod";
import { issueMessage } from "@/lib/validation";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth, signIn } from "@/lib/auth";
import { withImpliedRoles } from "@/lib/rbac";
import { rateLimit, TOO_MANY } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { sendVerificationEmail } from "@/lib/notify/auth-emails";
import { after } from "next/server";
import { sendEmail, escapeHtml } from "@/lib/email";
import { parseInviteList } from "@/lib/invite-list";
import { fullNameSchema } from "@/lib/names";
import { linkNewMember } from "@/lib/parents";
import { channelProblem } from "@/lib/discord-ownership";
import { sendChannelMessage, embed, COLORS, explainDiscordError } from "@/lib/discord";
import {
  canInvite, checkInviteRoles, newInviteToken, inviteUrl, daysFromNow, findUsableInvite, claimInvite, inviteAddressProblem,
  EMAIL_INVITE_DAYS, LINK_INVITE_DAYS,
} from "@/lib/invites";
import { plainArgs } from "@/lib/action-args";

type Fail = { success: false; error: string };

async function requireInviter() {
  const session = await auth();
  if (!session?.user?.teamId) return null;
  return canInvite(withImpliedRoles(session.user.roles)) ? session : null;
}

function refresh() {
  revalidatePath("/settings/invites");
}

// ── Email invites ───────────────────────────────────────────────────────────

export interface EmailInviteResult {
  email:  string;
  name?:  string | null;
  /** sent = emailed; link = created but not emailed (copy the link); skipped = see reason */
  status: "sent" | "link" | "skipped";
  reason?: string;
  url?:   string;
}

/**
 * Invite a list of people — plain addresses or "Name <address>" (as copied from an email's To: line).
 * Each gets a personal, single-use invite.
 */
export async function sendEmailInvitesAction(raw: string, pickedRoles: string[] = ["TEAM_MEMBER"]): Promise<{ success: true; results: EmailInviteResult[] } | Fail> {
  plainArgs(raw, pickedRoles);
  const session = await requireInviter();
  if (!session) return { success: false, error: "Only Head Mentors and Team Leadership can invite people." };
  const teamId = session.user.teamId!;
  // Roles they'll get on accepting — only ones the inviter may give
  const roleCheck = checkInviteRoles(withImpliedRoles(session.user.roles), pickedRoles);
  if (!roleCheck.ok) return { success: false, error: roleCheck.error };
  const roles = roleCheck.roles;

  const { entries, invalid } = parseInviteList(raw);
  if (entries.length === 0) {
    return { success: false, error: invalid.length ? `"${invalid[0].slice(0, 60)}" isn't an email address.` : "Enter at least one email address." };
  }
  if (entries.length > 50) return { success: false, error: "Up to 50 addresses at a time." };
  // 4 batches an hour per person keeps a compromised account from spamming through us
  if (!await rateLimit(`invites:user:${session.user.id}`, 4, 60 * 60)) return { success: false, error: TOO_MANY };

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { teamNumber: true, name: true } });
  if (!team) return { success: false, error: "Team not found." };
  const inviter = session.user.name ?? "Your team";

  const results: EmailInviteResult[] = invalid.slice(0, 20).map((t) => ({ email: t.slice(0, 100), status: "skipped", reason: "Not an email address" }));
  for (const { email, name } of entries) {
    if (!z.string().email().safeParse(email).success) { results.push({ email, name, status: "skipped", reason: "Not a valid email address" }); continue; }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { teamId: true, status: true },
    });
    if (existing?.teamId === teamId && existing.status === "ACTIVE") { results.push({ email, name, status: "skipped", reason: "Already on the team" }); continue; }

    // A fresh invite replaces any earlier one still waiting for this address
    await prisma.invite.updateMany({
      where: { teamId, kind: "EMAIL", email, acceptedAt: null, revokedAt: null },
      data:  { revokedAt: new Date() },
    });
    const invite = await prisma.invite.create({
      data: { teamId, kind: "EMAIL", email, name, roles, token: newInviteToken(), invitedById: session.user.id, expiresAt: daysFromNow(EMAIL_INVITE_DAYS) },
    });
    const url = inviteUrl(invite.token);

    const subject = `${inviter} invited you to Team ${team.teamNumber} on FRC Manager`;
    const first = name?.split(" ")[0];
    const hi = first ? `Hi ${first},\n\n` : "";
    const sent = await sendEmail({
      to: email,
      subject,
      text: `${hi}${inviter} invited you to join Team ${team.teamNumber} (${team.name}) on FRC Manager, where the team runs its tasks, tools, orders and calendar.\n\nAccept the invite: ${url}\n\nThe link works for ${EMAIL_INVITE_DAYS} days.`,
      html: `<div style="font-family:system-ui,sans-serif;max-width:480px;line-height:1.5;color:#1f2430">
        ${first ? `<p>Hi ${escapeHtml(first)},</p>` : ""}
        <p><b>${escapeHtml(inviter)}</b> invited you to join <b>Team ${team.teamNumber}</b> (${escapeHtml(team.name)}) on FRC Manager, where the team runs its tasks, tools, orders and calendar.</p>
        <p><a href="${url}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">Accept the invite</a></p>
        <p style="font-size:13px;color:#555">The link works for ${EMAIL_INVITE_DAYS} days. If the button doesn't work, open: ${url}</p>
      </div>`,
    }, { teamId });
    if (sent.sent) {
      await prisma.invite.update({ where: { id: invite.id }, data: { emailSent: true } });
      results.push({ email, name, status: "sent" });
    } else {
      results.push({ email, name, status: "link", reason: sent.error, url });
    }
  }

  refresh();
  return { success: true, results };
}

// ── Discord join link ───────────────────────────────────────────────────────

/** Post a team join link to a Discord channel. Anyone with it can join until it expires. */
export async function postDiscordInviteAction(channelId: string, pickedRoles: string[] = ["TEAM_MEMBER"]): Promise<{ success: true; url: string } | Fail> {
  plainArgs(channelId, pickedRoles);
  const session = await requireInviter();
  if (!session) return { success: false, error: "Only Head Mentors and Team Leadership can invite people." };
  const teamId = session.user.teamId!;
  const roleCheck = checkInviteRoles(withImpliedRoles(session.user.roles), pickedRoles);
  if (!roleCheck.ok) return { success: false, error: roleCheck.error };
  if (!/^\d{5,25}$/.test(channelId)) return { success: false, error: "Pick a channel." };

  const [configs, team] = await Promise.all([
    prisma.discordConfig.findMany({ where: { teamId, active: true }, select: { guildId: true } }),
    prisma.team.findUnique({ where: { id: teamId }, select: { teamNumber: true, name: true } }),
  ]);
  if (!configs.length) return { success: false, error: "Connect your Discord server first (Settings → Discord)." };
  if (!team) return { success: false, error: "Team not found." };
  // The bot is in other teams' servers too
  const problem = await channelProblem(configs.map((c) => c.guildId), [channelId]);
  if (problem) return { success: false, error: problem };

  const invite = await prisma.invite.create({
    data: { teamId, kind: "LINK", roles: roleCheck.roles, token: newInviteToken(), invitedById: session.user.id, postedTo: channelId, expiresAt: daysFromNow(LINK_INVITE_DAYS) },
  });
  const url = inviteUrl(invite.token);
  const until = invite.expiresAt.toLocaleDateString("en-US", { month: "long", day: "numeric" });

  try {
    await sendChannelMessage(channelId, null, [embed({
      title: `👋 Join Team ${team.teamNumber} on FRC Manager`,
      description: `We run our tasks, tools, orders and calendar on FRC Manager.\n\n**[Join the team](${url})** — create an account (or sign in) and you're in.\n\nThis link works until ${until}.`,
      color: COLORS.info,
    })]);
  } catch (e) {
    // Not posted, so don't leave a live link nobody can see
    await prisma.invite.update({ where: { id: invite.id }, data: { revokedAt: new Date() } });
    return { success: false, error: explainDiscordError(e instanceof Error ? e.message : String(e)) };
  }

  refresh();
  return { success: true, url };
}

export async function revokeInviteAction(inviteId: string): Promise<{ success: true } | Fail> {
  plainArgs(inviteId);
  const session = await requireInviter();
  if (!session) return { success: false, error: "Not allowed." };
  await prisma.invite.updateMany({
    where: { id: inviteId, teamId: session.user.teamId!, revokedAt: null },
    data:  { revokedAt: new Date() },
  });
  refresh();
  return { success: true };
}

// ── Accepting ───────────────────────────────────────────────────────────────

const NewAccountSchema = z.object({
  acceptTerms: z.literal(true, { message: TERMS_REQUIRED }),
  name:     fullNameSchema,
  email:    z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  parentOf: z.string().trim().max(300, "Keep the names under 300 characters.").optional(),
  password: z.string().min(8, "Password must be at least 8 characters.").max(200, "That password is too long."),
});

/** New to FRC Manager: create an account from the invite — approved, on the team — and sign in. */
export async function acceptInviteWithNewAccountAction(token: string, input: unknown): Promise<{ success: true } | Fail> {
  plainArgs(token);
  if (!await rateLimit(`invite-join:ip:${await clientIp()}`, 10, 60 * 60)) return { success: false, error: TOO_MANY };
  const usable = await findUsableInvite(token);
  if (!usable.ok) return { success: false, error: usable.reason };

  const parsed = NewAccountSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: issueMessage(parsed.error) };
  const { name, password, parentOf } = parsed.data;
  // An email invite is for that address
  const email = (usable.invite.email ?? parsed.data.email).toLowerCase();

  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (existing) return { success: false, error: "There's already an account with that email — sign in instead, then open the invite again." };

  const hashed = await bcrypt.hash(password, 12);
  // Claimed in the same transaction, so an emailed invite can't make two accounts
  const created = await prisma.$transaction(async (tx) => {
    if (!await claimInvite(tx, usable.invite)) return null;
    return tx.user.create({
      select: { id: true },
      data: {
        name, email,
        // Not confirmed yet: whoever sent the invite can see its link too, so having it doesn't prove the
        // address is theirs (Google and Discord sign-ins only join an account whose address is confirmed)
        emailVerified: null,
        password:   hashed,
        teamId:     usable.team.id,
        status:     "ACTIVE",
        approvedAt: new Date(),
        registrationNote: "Joined with an invite",
        parentOf:   parentOf || null,
        termsAcceptedAt: new Date(),
        roles:      { create: usable.invite.roles.map((role) => ({ role })) },
      },
    });
  });
  if (!created) return { success: false, error: "This invite has already been used. Sign in instead, or ask your team for a new one." };
  await linkNewMember(usable.team.id, created.id);
  revalidatePath("/settings/members");
  after(() => sendVerificationEmail(created.id).then(() => undefined));

  try {
    await signIn("credentials", { email, password, redirect: false });
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
    return { success: false, error: "Your account is ready — sign in to continue." };
  }
  return { success: true };
}

/** Already signed in (e.g. with Google): join the team from the invite. */
export async function acceptInviteAsCurrentUserAction(token: string, acceptTerms = false): Promise<{ success: true } | Fail> {
  plainArgs(token, acceptTerms);
  const session = await auth();
  if (!session?.user?.id) return { success: false, error: "Sign in first." };

  const usable = await findUsableInvite(token);
  if (!usable.ok) return { success: false, error: usable.reason };

  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true, teamId: true, status: true, termsAcceptedAt: true } });
  if (!me) return { success: false, error: "Account not found." };
  const wrongAddress = inviteAddressProblem(usable.invite, me.email);
  if (wrongAddress) return { success: false, error: wrongAddress };
  // Signed up with Google or Discord straight from the invite: agreeing to the terms is part of joining
  if (!me.termsAcceptedAt && !acceptTerms) return { success: false, error: TERMS_REQUIRED };
  if (me.teamId === usable.team.id && me.status === "ACTIVE") return { success: true }; // already in
  if (me.teamId && me.teamId !== usable.team.id && me.status === "ACTIVE") {
    return { success: false, error: "Your account already belongs to another team. Use a different account to join this one." };
  }

  // Joining a team gives exactly the invite's roles (nothing carried over from elsewhere)
  // Claimed in the same transaction, so an emailed invite is used once
  const joined = await prisma.$transaction(async (tx) => {
    if (!await claimInvite(tx, usable.invite)) return false;
    await tx.userRole.deleteMany({ where: { userId: session.user.id } });
    await tx.user.update({
      where: { id: session.user.id },
      data:  {
        teamId: usable.team.id, status: "ACTIVE", approvedAt: new Date(),
        ...(me.termsAcceptedAt ? {} : { termsAcceptedAt: new Date() }),
        roles: { create: usable.invite.roles.map((role) => ({ role })) },
      },
    });
    return true;
  });
  if (!joined) return { success: false, error: "This invite has already been used. Ask your team for a new one." };
  await linkNewMember(usable.team.id, session.user.id);
  revalidatePath("/", "layout");
  return { success: true };
}
