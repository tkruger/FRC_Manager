-- When a Head Mentor dismissed the "Getting started" banner on Home
ALTER TABLE "User" ADD COLUMN "setupHiddenAt" TIMESTAMP(3);
