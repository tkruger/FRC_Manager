-- Inviting someone new to FRC Manager as a super admin who isn't on any team
CREATE TABLE "SuperAdminInvite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "emailSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "SuperAdminInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SuperAdminInvite_tokenHash_key" ON "SuperAdminInvite"("tokenHash");
CREATE INDEX "SuperAdminInvite_email_idx" ON "SuperAdminInvite"("email");

ALTER TABLE "SuperAdminInvite" ADD CONSTRAINT "SuperAdminInvite_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
