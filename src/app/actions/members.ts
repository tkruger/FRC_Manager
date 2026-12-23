"use server";

import { linkNewMember } from "@/lib/parents";
import { newAccessCode } from "@/lib/security/crypto";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { Role } from "@/generated/prisma";
import { createNotification } from "@/lib/notifications";
import { sendApprovalEmail } from "@/lib/notify/approval-email";
import { after } from "next/server";
import { ALL_ROLES, LEADERSHIP_ROLES, ROLE_LABELS, grantableRoles, withImpliedRoles } from "@/lib/rbac";
import { ActionError, userMessage } from "@/lib/action-error";
import { plainArgs } from "@/lib/action-args";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.teamId) throw new ActionError("Not authenticated.");
  const isAdmin = session.user.roles.some((r) => LEADERSHIP_ROLES.includes(r as any));
  if (!isAdmin) throw new ActionError("Only Head Mentors and Team Leadership can manage team members.");
  return session;
}

const ROLE_VALUES: Role[] = ALL_ROLES;

/** The writes that give someone exactly `roles` — only removing and adding what changes, so the
 *  member's history shows the real change */
async function setRoles(userId: string, roles: Role[]) {
  const current = (await prisma.userRole.findMany({ where: { userId }, select: { role: true } })).map((r) => r.role);
  const add = roles.filter((r) => !current.includes(r));
  const remove = current.filter((r) => !roles.includes(r));
  return [
    ...(remove.length ? [prisma.userRole.deleteMany({ where: { userId, role: { in: remove } } })] : []),
    ...(add.length ? [prisma.userRole.createMany({ data: add.map((role) => ({ userId, role })) })] : []),
  ];
}

/**
 * Shared checks for any role assignment: the target must be on the caller's team,
 * roles must be real, only the roles the caller may grant can be added or removed (Team
 * Leadership: the Team roles; Head Mentors: any), and the team can never be left without
 * an active Head Mentor.
 */
async function checkRoleChange(
  actor: { id: string; teamId: string; roles: Role[] },
  userId: string,
  roles: Role[],
): Promise<string | null> {
  if (roles.length === 0) return "Assign at least one role.";
  if (roles.some((r) => !ROLE_VALUES.includes(r))) return "Unknown role.";

  const target = await prisma.user.findFirst({
    where:  { id: userId, teamId: actor.teamId },
    select: { isSuperAdmin: true, roles: { select: { role: true } } },
  });
  if (!target) return "Member not found.";

  const wasHead = target.roles.some((r) => r.role === "HEAD_MENTOR");
  const isHead  = roles.includes("HEAD_MENTOR");
  // Super admins (who run the app) always stay Head Mentors of their team
  if (target.isSuperAdmin && wasHead && !isHead) return "Super admins keep the Head Mentor role.";
  if (wasHead !== isHead && !actor.roles.includes("HEAD_MENTOR")) {
    return "Only a Head Mentor can grant or remove the Head Mentor role.";
  }
  // Roles being added or removed must be ones the caller may hand out
  const had = target.roles.map((r) => r.role);
  const changed = [...roles.filter((r) => !had.includes(r)), ...had.filter((r) => !roles.includes(r))];
  const allowed = grantableRoles(withImpliedRoles(actor.roles));
  const blocked = changed.filter((r) => !allowed.includes(r));
  if (blocked.length) return `Only a Head Mentor can give or take away the ${blocked.map((r) => ROLE_LABELS[r]).join(", ")} role${blocked.length === 1 ? "" : "s"}.`;
  if (wasHead && !isHead) {
    const others = await prisma.user.count({
      where: { teamId: actor.teamId, status: "ACTIVE", id: { not: userId }, roles: { some: { role: "HEAD_MENTOR" } } },
    });
    if (others === 0) return "The team needs at least one active Head Mentor.";
  }
  return null;
}

export async function approveMemberAction(
  userId: string,
  roles: Role[]
): Promise<{ success: boolean; error?: string }> {
  plainArgs(userId, roles);
  try {
    const session = await requireAdmin();
    const invalid = await checkRoleChange({ id: session.user.id, teamId: session.user.teamId!, roles: session.user.roles }, userId, roles);
    if (invalid) return { success: false, error: invalid };

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId, teamId: session.user.teamId },
        data: { status: "ACTIVE", approvedAt: new Date(), approvedBy: session.user.id },
      }),
      ...await setRoles(userId, roles),
    ]);
    // A parent's named students (or a student's parents) on the team
    await linkNewMember(session.user.teamId!, userId);

    await createNotification({
      userId,
      type: "ACCOUNT_APPROVED",
      topic: "account",
      title: "Your account has been approved! Welcome to the team.",
      linkUrl: "/dashboard",
    });
    // Email too — they're usually not signed in yet. Sent after the response so approving stays quick.
    after(() => sendApprovalEmail(userId));

    revalidatePath("/settings/members");
    return { success: true };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}

export async function denyMemberAction(
  userId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  plainArgs(userId, reason);
  try {
    const session = await requireAdmin();

    // Deny is for pending registrations only — active members are suspended instead
    const denied = await prisma.user.updateMany({
      where: { id: userId, teamId: session.user.teamId, status: "PENDING" },
      data: { status: "DENIED", deniedAt: new Date(), deniedReason: reason?.trim().slice(0, 500) || null },
    });
    if (denied.count === 0) return { success: false, error: "No pending registration found." };

    revalidatePath("/settings/members");
    return { success: true };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}

export async function updateMemberRolesAction(
  userId: string,
  roles: Role[]
): Promise<{ success: boolean; error?: string }> {
  plainArgs(userId, roles);
  try {
    const session = await requireAdmin();
    // Only super admins change their own roles (anyone else could lock themselves out)
    if (userId === session.user.id && !session.user.isSuperAdmin) return { success: false, error: "You can't change your own roles — ask another Head Mentor." };
    // Previously had no team check: leadership on any team could change anyone's roles
    const invalid = await checkRoleChange({ id: session.user.id, teamId: session.user.teamId!, roles: session.user.roles }, userId, roles);
    if (invalid) return { success: false, error: invalid };

    await prisma.$transaction(await setRoles(userId, roles));

    revalidatePath("/settings/members");
    return { success: true };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}

export async function suspendMemberAction(userId: string): Promise<{ success: boolean; error?: string }> {
  plainArgs(userId);
  try {
    const session = await requireAdmin();
    if (userId === session.user.id) return { success: false, error: "You can't suspend yourself." };
    // Suspending a Head Mentor is a Head Mentor decision (and never the last one)
    const target = await prisma.user.findFirst({
      where:  { id: userId, teamId: session.user.teamId },
      select: { roles: { select: { role: true } } },
    });
    if (!target) return { success: false, error: "Member not found." };
    if (target.roles.some((r) => r.role === "HEAD_MENTOR")) {
      const invalid = await checkRoleChange(
        { id: session.user.id, teamId: session.user.teamId!, roles: session.user.roles }, userId, ["TEAM_MEMBER"],
      );
      if (invalid) return { success: false, error: invalid.replace("grant or remove the Head Mentor role", "suspend a Head Mentor") };
    }
    await prisma.user.update({
      where: { id: userId, teamId: session.user.teamId },
      data: { status: "SUSPENDED" },
    });
    revalidatePath("/settings/members");
    return { success: true };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}

/**
 * Delete a member. Someone with no history is deleted outright. Someone with history
 * (orders they requested, safety reports, tool checkouts, certifications) can't be removed
 * without breaking those records, so their personal details are erased instead: they show as
 * "Former member", lose every sign-in, role and device, and can never sign in again.
 * Task assignments are removed either way. Same Head Mentor rules as suspending.
 */
export async function deleteMemberAction(userId: string): Promise<{ success: boolean; error?: string; erased?: boolean }> {
  plainArgs(userId);
  try {
    const session = await requireAdmin();
    if (userId === session.user.id) return { success: false, error: "You can't delete yourself." };
    const teamId = session.user.teamId!;

    const target = await prisma.user.findFirst({
      where:  { id: userId, teamId, deletedAt: null },
      select: {
        name: true,
        roles: { select: { role: true } },
        _count: { select: { purchaseRequests: true, incidentReports: true, toolCheckouts: true, userCertifications: true } },
      },
    });
    if (!target) return { success: false, error: "Member not found." };
    if (target.roles.some((r) => r.role === "HEAD_MENTOR")) {
      const invalid = await checkRoleChange({ id: session.user.id, teamId, roles: session.user.roles }, userId, ["TEAM_MEMBER"]);
      if (invalid) return { success: false, error: invalid.replace("grant or remove the Head Mentor role", "delete a Head Mentor") };
    }

    const c = target._count;
    const hasHistory = c.purchaseRequests + c.incidentReports + c.toolCheckouts + c.userCertifications > 0;

    await prisma.$transaction(async (tx) => {
      // Personal, per-device and per-person things go either way
      await tx.notification.deleteMany({ where: { userId } });
      await tx.user.update({ where: { id: userId }, data: { assignedTasks: { set: [] } } });
      // Their projects need a new owner (a lead picks one)
      await tx.project.updateMany({ where: { ownerId: userId }, data: { ownerId: null } });

      if (!hasHistory) {
        await tx.user.delete({ where: { id: userId } }); // roles, sign-ins, devices, drafts follow (cascade)
        return;
      }
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.account.deleteMany({ where: { userId } });
      await tx.twoFactorPass.deleteMany({ where: { userId } });
      await tx.twoFactorBackupCode.deleteMany({ where: { userId } });
      await tx.twoFactor.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.pushSubscription.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.orderDraft.deleteMany({ where: { userId } });
      await tx.parentLink.deleteMany({ where: { OR: [{ parentId: userId }, { studentId: userId }] } });
      await tx.discordLink.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.user.update({
        where: { id: userId },
        data: {
          name: "Former member",
          email: `deleted-${userId}@deleted.invalid`,
          password: null, image: null, registrationNote: null, parentOf: null, timezone: null,
          isSuperAdmin: false,
          status: "DENIED",
          deniedReason: "Deleted",
          deletedAt: new Date(),
        },
      });
    });

    revalidatePath("/settings/members");
    return { success: true, erased: hasHistory };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}

/**
 * Set the team access code (anyone who enters it joins as an approved Team Member).
 * `generate` makes a random one; a code you type must be at least 12 characters so it
 * can't be guessed. Blank turns it off.
 */
export async function updateTeamAccessCodeAction(
  code: string,
  generate = false,
): Promise<{ success: boolean; error?: string; code?: string | null }> {
  plainArgs(code, generate);
  try {
    const session = await requireAdmin();
    const value = generate ? newAccessCode() : code.trim();
    if (value && value.length < 12) return { success: false, error: "Use at least 12 characters, or tap Generate for a random code." };
    if (value.length > 64) return { success: false, error: "Keep the code under 64 characters." };
    await prisma.team.update({
      where: { id: session.user.teamId },
      data: { accessCode: value || null },
    });
    revalidatePath("/settings/members");
    return { success: true, code: value || null };
  } catch (e) {
    return { success: false, error: userMessage(e) };
  }
}
