// Inviting someone as a super admin who isn't on any team: they approve teams and see statistics, and
// have no team's data. Separate from team invites (lib/invites.ts), which always join a team. Server-only.

import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { appUrl } from "@/lib/app-url";
import { newInviteToken } from "@/lib/invites";

export const ADMIN_INVITE_DAYS = 7;

/** Only the hash is kept: the link can't be read back from the database */
const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** A new invite for this address, replacing any still waiting. The link is only available here. */
export async function createAdminInvite(email: string, invitedById: string): Promise<{ id: string; url: string }> {
  const token = newInviteToken();
  const [, invite] = await prisma.$transaction([
    prisma.superAdminInvite.updateMany({ where: { email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.superAdminInvite.create({
      data:   { email, invitedById, tokenHash: hash(token), expiresAt: new Date(Date.now() + ADMIN_INVITE_DAYS * 86_400_000) },
      select: { id: true },
    }),
  ]);
  return { id: invite.id, url: `${appUrl()}/admin-invite/${token}` };
}

/** Still good: not used, cancelled or expired, and whoever sent it is still a super admin */
const usable = () => ({
  acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() },
  invitedBy: { isSuperAdmin: true, status: "ACTIVE" as const },
});

export function findAdminInvite(token: string) {
  return prisma.superAdminInvite.findFirst({
    where:  { tokenHash: hash(token), ...usable() },
    select: { id: true, email: true, emailSent: true, invitedBy: { select: { name: true } } },
  });
}

/** Use it up, inside the transaction that makes them a super admin. False if someone just did, or it was cancelled. */
export async function claimAdminInvite(tx: Pick<typeof prisma, "superAdminInvite">, id: string): Promise<boolean> {
  const { count } = await tx.superAdminInvite.updateMany({ where: { id, ...usable() }, data: { acceptedAt: new Date() } });
  return count === 1;
}

export function pendingAdminInvites() {
  return prisma.superAdminInvite.findMany({
    where: usable(), orderBy: { createdAt: "desc" },
    select: { id: true, email: true, emailSent: true, expiresAt: true },
  });
}
