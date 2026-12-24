"use server";

// Platform administration (super admins): approving teams that are new to FRC Manager,
// and managing who else is a super admin. Not tied to any one team.

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { teamApproved } from "@/lib/notify/events";
import { sendApprovalEmail } from "@/lib/notify/approval-email";
import { sendTeamRequestEmail, sendTeamRequestTestEmail, saveTeamRequestEmailSettings, TeamRequestEmailSchema } from "@/lib/notify/team-request-email";
import { after } from "next/server";
import { plainArgs } from "@/lib/action-args";
import { z } from "zod";
import { ADMIN_INVITE_DAYS, createAdminInvite } from "@/lib/admin-invites";
import { sendEmail, escapeHtml } from "@/lib/email";
import { rateLimit, TOO_MANY } from "@/lib/security/rate-limit";

type Result = { success: true; message?: string } | { success: false; error: string };

/** The signed-in user, if they're an active super admin (checked in the database, not the session) */
async function requireSuperAdmin() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const me = await prisma.user.findUnique({
    where:  { id: session.user.id },
    select: { id: true, name: true, isSuperAdmin: true, status: true },
  });
  return me?.isSuperAdmin && me.status === "ACTIVE" ? me : null;
}

function refresh() {
  revalidatePath("/settings/admin");
}

/**
 * Approve a new team: it becomes active, and the person who registered it (its first
 * member) is approved as its Head Mentor. Anyone else who registered for the team in the
 * meantime stays pending for that Head Mentor to review.
 */
export async function approveTeamAction(teamId: string): Promise<Result> {
  plainArgs(teamId);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can approve teams." };

  const team = await prisma.team.findUnique({
    where:  { id: teamId },
    select: { id: true, teamNumber: true, status: true, users: { where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, name: true } } },
  });
  if (!team) return { success: false, error: "Team not found." };
  if (team.status !== "PENDING") return { success: false, error: "This team has already been reviewed." };
  const founder = team.users[0];

  await prisma.$transaction(async (tx) => {
    await tx.team.update({ where: { id: team.id }, data: { status: "ACTIVE", reviewedAt: new Date(), reviewedById: me.id } });
    if (founder) {
      await tx.user.update({ where: { id: founder.id }, data: { status: "ACTIVE" } });
      await tx.userRole.createMany({ data: [{ userId: founder.id, role: "HEAD_MENTOR" }], skipDuplicates: true });
    }
  });
  if (founder) {
    await teamApproved(founder.id, team.teamNumber);
    after(() => sendApprovalEmail(founder.id, { newTeam: true }));
  }

  refresh();
  return { success: true, message: founder ? `Team ${team.teamNumber} approved — ${founder.name} is its Head Mentor.` : `Team ${team.teamNumber} approved.` };
}

/** Deny a new team: it can't be used, and everyone waiting to join it is denied. */
export async function denyTeamAction(teamId: string): Promise<Result> {
  plainArgs(teamId);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can deny teams." };

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true, teamNumber: true, status: true } });
  if (!team) return { success: false, error: "Team not found." };
  if (team.status !== "PENDING") return { success: false, error: "This team has already been reviewed." };

  await prisma.$transaction([
    prisma.team.update({ where: { id: team.id }, data: { status: "DENIED", reviewedAt: new Date(), reviewedById: me.id } }),
    prisma.user.updateMany({ where: { teamId: team.id, status: "PENDING" }, data: { status: "DENIED" } }),
  ]);

  refresh();
  return { success: true, message: `Team ${team.teamNumber} denied.` };
}

/**
 * Delete a new team's request — for one made by mistake (a wrong team number, a duplicate).
 * Unlike Deny, the team number can register again: the team and the accounts waiting on it
 * are removed, as if they never signed up (they can sign up again with the same email).
 * A team still waiting can't have any data of its own, so nothing else is lost.
 */
export async function deleteTeamRequestAction(teamId: string): Promise<Result> {
  plainArgs(teamId);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can delete team requests." };

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true, teamNumber: true, status: true } });
  if (!team) return { success: false, error: "Team not found." };
  if (team.status !== "PENDING") return { success: false, error: "This team has already been reviewed." };

  try {
    await prisma.$transaction(async (tx) => {
      const users = await tx.user.findMany({ where: { teamId: team.id }, select: { id: true, status: true } });
      // Only ever people still waiting (a waiting team has no access code, so nobody is approved on it)
      if (users.some((u) => u.status !== "PENDING" && u.status !== "DENIED")) throw new Error("active");
      const ids = users.map((u) => u.id);
      await tx.notification.deleteMany({ where: { userId: { in: ids } } });
      await tx.parentLink.deleteMany({ where: { OR: [{ parentId: { in: ids } }, { studentId: { in: ids } }] } });
      await tx.user.deleteMany({ where: { id: { in: ids } } }); // sign-ins and devices follow (cascade)
      await tx.team.delete({ where: { id: team.id } });          // its suggested sub-categories follow
    });
  } catch {
    return { success: false, error: `Team ${team.teamNumber} couldn't be deleted — it has members or data. Deny it instead.` };
  }

  refresh();
  return { success: true, message: `Team ${team.teamNumber}'s request was deleted. The team number can register again.` };
}

/** Email the person who registered a waiting team (again) to check they're its Head Mentor, super admins on CC. */
export async function resendTeamRequestEmailAction(teamId: string): Promise<Result> {
  plainArgs(teamId);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can email team requests." };

  const res = await sendTeamRequestEmail(teamId);
  if (!res.sent) return { success: false, error: res.error ?? "The email couldn't be sent." };
  refresh();
  return { success: true, message: `Emailed ${res.to}${res.cc ? ` (${res.cc} super admin${res.cc === 1 ? "" : "s"} on CC)` : ""}.` };
}

/** Save the Head Mentor check email: its subject and text, and whether it goes out when a new team registers. */
export async function saveTeamRequestEmailAction(input: unknown): Promise<Result> {
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can change this email." };
  const parsed = TeamRequestEmailSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Check the email." };
  await saveTeamRequestEmailSettings(parsed.data, me.id);
  refresh();
  return { success: true, message: "Email saved." };
}

/** Send the Head Mentor check email as written (saved or not) to yourself only, to see how it looks. */
export async function sendTeamRequestTestEmailAction(input: unknown): Promise<Result> {
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can send this." };
  const parsed = TeamRequestEmailSchema.pick({ subject: true, body: true }).safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Check the email." };
  const user = await prisma.user.findUnique({ where: { id: me.id }, select: { email: true } });
  if (!user) return { success: false, error: "Account not found." };
  const res = await sendTeamRequestTestEmail(parsed.data, user.email);
  return res.sent ? { success: true, message: `Test sent to ${user.email}.` } : { success: false, error: res.error ?? "The test couldn't be sent." };
}

/** Make an existing user a super admin, by email. `canInvite`: there's no account to make one, so offer to invite them. */
export async function grantSuperAdminAction(email: string): Promise<Result | { success: false; error: string; canInvite: true }> {
  plainArgs(email);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can add super admins." };

  const user = await prisma.user.findFirst({
    where:  { email: { equals: email.trim(), mode: "insensitive" } },
    select: { id: true, name: true, isSuperAdmin: true, status: true, teamId: true, password: true, termsAcceptedAt: true },
  });
  // A super admin without a team who was removed: their account is still there, but can't sign in until this
  const returning = user?.status === "PENDING" && !user.teamId && !!user.password && !!user.termsAcceptedAt;
  // Nobody yet, or signed up with Google or Discord and never chose a team
  if (!user || (user.status === "PENDING" && !user.teamId && !returning)) return { success: false, error: "No FRC Manager account uses that email.", canInvite: true };
  if (user.status !== "ACTIVE" && !returning) return { success: false, error: `${user.name}'s account isn't active.` };
  if (user.isSuperAdmin) return { success: false, error: `${user.name} is already a super admin.` };

  await prisma.user.update({ where: { id: user.id }, data: { isSuperAdmin: true, ...(returning ? { status: "ACTIVE" as const } : {}) } });
  refresh();
  return { success: true, message: `${user.name} is now a super admin.` };
}

/**
 * Invite someone who has no account as a super admin without a team. They're emailed a link; when the
 * email can't be sent, the link comes back for you to send yourself.
 */
export async function inviteSuperAdminAction(emailIn: string): Promise<{ success: true; message: string; url?: string } | { success: false; error: string }> {
  plainArgs(emailIn);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can add super admins." };
  const email = String(emailIn).trim().toLowerCase();
  if (email.length > 254 || !z.string().email().safeParse(email).success) return { success: false, error: "Enter a valid email address." };
  if (!await rateLimit(`admin-invites:user:${me.id}`, 10, 60 * 60)) return { success: false, error: TOO_MANY };
  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { status: true, teamId: true } });
  if (existing && !(existing.status === "PENDING" && !existing.teamId)) return { success: false, error: "That email already has an account." };

  const { id, url } = await createAdminInvite(email, me.id);
  const about = "As a super admin you approve new teams and see how much teams use the app. You won't be on a team or see any team's data. You'll need two-factor authentication, so have your phone ready.";
  const sent = await sendEmail({
    to: email,
    subject: `${me.name} invited you to be an FRC Manager super admin`,
    text: `${me.name} invited you to be a super admin of FRC Manager.\n\n${about}\n\nAccept the invite: ${url}\n\nThe link is only for you. It works once, for ${ADMIN_INVITE_DAYS} days. If you weren't expecting this, ignore it.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px;line-height:1.5;color:#1f2430">
      <p><b>${escapeHtml(me.name)}</b> invited you to be a <b>super admin</b> of FRC Manager.</p>
      <p>${about}</p>
      <p><a href="${url}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">Accept the invite</a></p>
      <p style="font-size:13px;color:#555">The link is only for you. It works once, for ${ADMIN_INVITE_DAYS} days. If you weren't expecting this, ignore it. If the button doesn't work, open: ${url}</p>
    </div>`,
  });
  if (sent.sent) await prisma.superAdminInvite.update({ where: { id }, data: { emailSent: true } });
  refresh();
  return sent.sent
    ? { success: true, message: `Invite emailed to ${email}.` }
    : { success: true, message: "The invite is ready, but it couldn't be emailed. Copy the link and send it yourself.", url };
}

/** Cancel an invite that hasn't been used: its link stops working */
export async function cancelSuperAdminInviteAction(id: string): Promise<Result> {
  plainArgs(id);
  if (!await requireSuperAdmin()) return { success: false, error: "Only super admins can do this." };
  await prisma.superAdminInvite.updateMany({ where: { id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  refresh();
  return { success: true, message: "Invite canceled." };
}

/** Remove a super admin. There's always at least one left. */
export async function revokeSuperAdminAction(userId: string): Promise<Result> {
  plainArgs(userId);
  const me = await requireSuperAdmin();
  if (!me) return { success: false, error: "Only super admins can remove super admins." };

  const others = await prisma.user.count({ where: { isSuperAdmin: true, status: "ACTIVE", id: { not: userId } } });
  if (others === 0) return { success: false, error: "There has to be at least one super admin." };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { teamId: true, status: true } });
  if (!target) return { success: false, error: "Account not found." };
  // Not on a team: back to an account that has yet to choose one, so there's nothing it can open
  const user = await prisma.user.update({
    where: { id: userId },
    data:  { isSuperAdmin: false, ...(!target.teamId && target.status === "ACTIVE" ? { status: "PENDING" as const } : {}) },
    select: { name: true },
  });
  refresh();
  return { success: true, message: `${user.name} is no longer a super admin.` };
}
