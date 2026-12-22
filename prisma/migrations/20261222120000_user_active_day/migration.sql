-- One row per person per day they opened the app (for the super admins' team statistics)
CREATE TABLE "UserActiveDay" (
    "userId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "UserActiveDay_pkey" PRIMARY KEY ("userId", "day")
);

CREATE INDEX "UserActiveDay_teamId_day_idx" ON "UserActiveDay"("teamId", "day");

ALTER TABLE "UserActiveDay" ADD CONSTRAINT "UserActiveDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserActiveDay" ADD CONSTRAINT "UserActiveDay_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
