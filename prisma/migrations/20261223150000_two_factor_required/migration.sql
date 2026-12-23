-- Mentors and Head Mentors must have two-factor on by this time; after it they can only set it up
ALTER TABLE "User" ADD COLUMN "twoFactorDueAt" TIMESTAMP(3);
ALTER TYPE "NotificationType" ADD VALUE 'TWO_FACTOR';
