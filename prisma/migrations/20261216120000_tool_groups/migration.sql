-- Tool groups: each kind of tool (Cordless drill) becomes a record, filed by type (the folder)
-- and an optional sub-category; each physical tool is a unit in its group. Release 1 of 2: the
-- old per-unit copies (Tool.name, toolType, certification, interval, cost; PackListItem.toolName)
-- stay and are kept in step, and are dropped in a later release.

-- AlterTable
ALTER TABLE "Tool" ADD COLUMN     "groupId" TEXT;

-- AlterTable
ALTER TABLE "PackListItem" ADD COLUMN     "toolGroupId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseLineItem" ADD COLUMN     "toolGroupId" TEXT;

-- CreateTable
CREATE TABLE "ToolGroup" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "toolType" "ToolType" NOT NULL DEFAULT 'OTHER',
    "subcategoryId" TEXT,
    "description" TEXT,
    "image" TEXT,
    "requiresCertification" BOOLEAN NOT NULL DEFAULT false,
    "certificationName" TEXT,
    "maintenanceIntervalDays" INTEGER,
    "replacementCost" DOUBLE PRECISION,
    "partNumber" TEXT,
    "preferredVendor" TEXT,
    "productUrl" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ToolGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolSubcategory" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "toolType" "ToolType" NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ToolSubcategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ToolGroup_teamId_idx" ON "ToolGroup"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "ToolSubcategory_teamId_toolType_name_key" ON "ToolSubcategory"("teamId", "toolType", "name");

-- CreateIndex
CREATE INDEX "Tool_groupId_idx" ON "Tool"("groupId");

-- AddForeignKey
ALTER TABLE "Tool" ADD CONSTRAINT "Tool_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ToolGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolGroup" ADD CONSTRAINT "ToolGroup_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolGroup" ADD CONSTRAINT "ToolGroup_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "ToolSubcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolSubcategory" ADD CONSTRAINT "ToolSubcategory_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackListItem" ADD CONSTRAINT "PackListItem_toolGroupId_fkey" FOREIGN KEY ("toolGroupId") REFERENCES "ToolGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseLineItem" ADD CONSTRAINT "PurchaseLineItem_toolGroupId_fkey" FOREIGN KEY ("toolGroupId") REFERENCES "ToolGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Sub-categories every team starts with ─────────────────────────────────────
INSERT INTO "ToolSubcategory" ("id", "teamId", "toolType", "name")
SELECT gen_random_uuid()::text, t."id", s.tt::"ToolType", s.name
FROM "Team" t
CROSS JOIN (VALUES
  ('HAND_TOOL', 'Hex keys'),
  ('HAND_TOOL', 'Wrenches'),
  ('HAND_TOOL', 'Screwdrivers'),
  ('HAND_TOOL', 'Pliers & cutters'),
  ('HAND_TOOL', 'Sockets & ratchets'),
  ('HAND_TOOL', 'Files & deburring'),
  ('HAND_TOOL', 'Clamps'),
  ('POWER_TOOL', 'Drills & drivers'),
  ('POWER_TOOL', 'Saws'),
  ('POWER_TOOL', 'Grinders & sanders'),
  ('MEASUREMENT', 'Calipers'),
  ('MEASUREMENT', 'Squares & rulers'),
  ('MEASUREMENT', 'Tape measures'),
  ('SAFETY_EQUIPMENT', 'Eye protection'),
  ('SAFETY_EQUIPMENT', 'Hearing protection'),
  ('ELECTRICAL_TEST', 'Multimeters'),
  ('ELECTRICAL_TEST', 'Crimpers & strippers'),
  ('ELECTRICAL_TEST', 'Soldering')
) AS s(tt, name)
ON CONFLICT DO NOTHING;

-- ── One group per name the tools list showed as one card ────────────────────────
-- Same name ignoring case and spacing (trimmed, inner runs of spaces collapsed)
ALTER TABLE "Tool" ADD COLUMN "_gk" TEXT;
UPDATE "Tool" SET "_gk" = lower(regexp_replace(regexp_replace("name", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'));

CREATE TABLE "_tool_group_map" ("teamId" TEXT NOT NULL, "_gk" TEXT NOT NULL, "id" TEXT NOT NULL, "anyActive" BOOLEAN NOT NULL);
INSERT INTO "_tool_group_map"
SELECT "teamId", "_gk", gen_random_uuid()::text, bool_or(NOT "retired") FROM "Tool" GROUP BY "teamId", "_gk";

-- Settings come from the units still in use (from all of them when every unit is retired):
--   name: the earliest unit's spelling · type: the most common · certification: required if
--   any unit required it, the most common certificate · interval: the shortest · cost: the most
--   common · photo: the most recently updated unit's
CREATE VIEW "_tool_units" AS
SELECT t.*, m."id" AS "gid" FROM "Tool" t
JOIN "_tool_group_map" m ON m."teamId" = t."teamId" AND m."_gk" = t."_gk"
WHERE NOT t."retired" OR NOT m."anyActive";

INSERT INTO "ToolGroup" ("id", "teamId", "name", "toolType", "requiresCertification", "maintenanceIntervalDays", "archived", "createdAt", "updatedAt")
SELECT m."id", m."teamId",
  (SELECT regexp_replace(regexp_replace(u."name", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g') FROM "_tool_units" u WHERE u."gid" = m."id" ORDER BY u."createdAt", u."id" LIMIT 1),
  (SELECT u."toolType" FROM "_tool_units" u WHERE u."gid" = m."id" GROUP BY u."toolType" ORDER BY count(*) DESC, min(u."createdAt") LIMIT 1),
  (SELECT bool_or(u."requiresCertification") FROM "_tool_units" u WHERE u."gid" = m."id"),
  (SELECT min(u."maintenanceIntervalDays") FROM "_tool_units" u WHERE u."gid" = m."id"),
  NOT m."anyActive",
  (SELECT min(t."createdAt") FROM "Tool" t WHERE t."teamId" = m."teamId" AND t."_gk" = m."_gk"),
  CURRENT_TIMESTAMP
FROM "_tool_group_map" m;

UPDATE "ToolGroup" g SET
  "certificationName" = (SELECT u."certificationName" FROM "_tool_units" u WHERE u."gid" = g."id" AND u."certificationName" IS NOT NULL AND btrim(u."certificationName") <> ''
                         GROUP BY u."certificationName" ORDER BY bool_or(u."requiresCertification") DESC, count(*) DESC, min(u."createdAt") LIMIT 1),
  "replacementCost"   = (SELECT u."replacementCost" FROM "_tool_units" u WHERE u."gid" = g."id" AND u."replacementCost" IS NOT NULL
                         GROUP BY u."replacementCost" ORDER BY count(*) DESC, min(u."createdAt") LIMIT 1),
  "image"             = (SELECT u."image" FROM "_tool_units" u WHERE u."gid" = g."id" AND u."image" IS NOT NULL AND u."image" <> ''
                         ORDER BY u."updatedAt" DESC LIMIT 1)
WHERE g."id" IN (SELECT "id" FROM "_tool_group_map");

-- Every unit joins its group; a photo that's the same as the group's becomes the group's
UPDATE "Tool" t SET "groupId" = m."id"
FROM "_tool_group_map" m WHERE m."teamId" = t."teamId" AND m."_gk" = t."_gk";
UPDATE "Tool" t SET "image" = NULL FROM "ToolGroup" g WHERE g."id" = t."groupId" AND t."image" = g."image";

-- The per-unit copies now match their group
UPDATE "Tool" t SET
  "name" = g."name", "toolType" = g."toolType",
  "requiresCertification" = g."requiresCertification", "certificationName" = g."certificationName",
  "maintenanceIntervalDays" = g."maintenanceIntervalDays", "replacementCost" = g."replacementCost"
FROM "ToolGroup" g WHERE g."id" = t."groupId";

-- ── Pack list lines point at their group ───────────────────────────────────────
UPDATE "PackListItem" p SET "toolGroupId" = m."id", "toolName" = g."name"
FROM "_tool_group_map" m JOIN "ToolGroup" g ON g."id" = m."id"
WHERE p."toolName" IS NOT NULL AND m."teamId" = p."teamId"
  AND m."_gk" = lower(regexp_replace(regexp_replace(p."toolName", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'));
-- A line naming a tool the team doesn't have (it could never be scanned) is ticked by hand
UPDATE "PackListItem" SET "label" = COALESCE("label", "toolName"), "toolName" = NULL
WHERE "toolName" IS NOT NULL AND "toolGroupId" IS NULL;

DROP VIEW "_tool_units";
DROP TABLE "_tool_group_map";
ALTER TABLE "Tool" DROP COLUMN "_gk";

ALTER TABLE "Tool" ALTER COLUMN "groupId" SET NOT NULL;

-- One group per name, ignoring case
CREATE UNIQUE INDEX "ToolGroup_teamId_lower_name_key" ON "ToolGroup" ("teamId", lower("name"));
CREATE INDEX "ToolGroup_subcategoryId_idx" ON "ToolGroup"("subcategoryId");
CREATE INDEX "PackListItem_toolGroupId_idx" ON "PackListItem"("toolGroupId");
