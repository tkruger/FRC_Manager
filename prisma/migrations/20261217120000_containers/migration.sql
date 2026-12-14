-- Containers and the Packing tab: locations become a two-level tree (a toolbox has drawers, a
-- tote or case can have sections) with a kind, an order and a "travels to competitions" flag; a
-- tool's home becomes a real link to a location; pack list lines get a kind, a container, an
-- exact tool and part box details; a packed line can carry a hand count.

-- CreateEnum
CREATE TYPE "LocationKind" AS ENUM ('SHELF', 'CABINET', 'TOOLBOX', 'DRAWER', 'TOTE', 'CASE', 'CART', 'SECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "PackLineKind" AS ENUM ('TOOL_GROUP', 'TOOL', 'PART_BOX', 'OTHER');

-- DropIndex
DROP INDEX "ToolLocation_teamId_name_key";

-- AlterTable
ALTER TABLE "Tool" ADD COLUMN     "homeLocationId" TEXT;

-- AlterTable
ALTER TABLE "ToolLocation" ADD COLUMN     "kind" "LocationKind" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "travels" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PackListItem" ADD COLUMN     "kind" "PackLineKind" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "locationId" TEXT,
ADD COLUMN     "subcategoryId" TEXT,
ADD COLUMN     "toolId" TEXT;

-- AlterTable
ALTER TABLE "PackEntry" ADD COLUMN     "count" INTEGER;

-- CreateIndex
CREATE INDEX "Tool_homeLocationId_idx" ON "Tool"("homeLocationId");

-- CreateIndex
CREATE INDEX "ToolLocation_parentId_idx" ON "ToolLocation"("parentId");

-- CreateIndex
CREATE INDEX "PackListItem_locationId_idx" ON "PackListItem"("locationId");

-- AddForeignKey
ALTER TABLE "Tool" ADD CONSTRAINT "Tool_homeLocationId_fkey" FOREIGN KEY ("homeLocationId") REFERENCES "ToolLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolLocation" ADD CONSTRAINT "ToolLocation_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ToolLocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackListItem" ADD CONSTRAINT "PackListItem_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ToolLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackListItem" ADD CONSTRAINT "PackListItem_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "Tool"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackListItem" ADD CONSTRAINT "PackListItem_subcategoryId_fkey" FOREIGN KEY ("subcategoryId") REFERENCES "InventorySubcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Locations ──────────────────────────────────────────────────────────────────
-- Names were unique per team (case-sensitively); now unique within their parent ignoring case.
-- Any that differ only by case get a number so the new index can be built.
UPDATE "ToolLocation" l SET "name" = l."name" || ' (' || d.n || ')'
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "teamId", lower("name") ORDER BY "createdAt", "id") AS n FROM "ToolLocation"
) d
WHERE d."id" = l."id" AND d.n > 1;

-- A first guess at each kind from its name (the team can change it)
UPDATE "ToolLocation" SET "kind" = CASE
  WHEN "name" ~* 'tool ?box|tool ?chest' THEN 'TOOLBOX'::"LocationKind"
  WHEN "name" ~* 'tote|\mbins?\M'           THEN 'TOTE'::"LocationKind"
  WHEN "name" ~* 'case'                  THEN 'CASE'::"LocationKind"
  WHEN "name" ~* 'cart'                  THEN 'CART'::"LocationKind"
  WHEN "name" ~* 'cabinet'               THEN 'CABINET'::"LocationKind"
  WHEN "name" ~* 'shel(f|ves)|rack'      THEN 'SHELF'::"LocationKind"
  ELSE 'OTHER'::"LocationKind" END;

-- Places things were packed into, and totes and cases, go to competitions
UPDATE "ToolLocation" l SET "travels" = true
WHERE l."kind" IN ('TOTE', 'CASE') OR EXISTS (SELECT 1 FROM "PackEntry" e WHERE e."locationId" = l."id");

CREATE UNIQUE INDEX "ToolLocation_teamId_parentId_lower_name_key" ON "ToolLocation" ("teamId", COALESCE("parentId", ''), lower("name"));

-- ── Tools' homes: the location with that name ────────────────────────────────────
UPDATE "Tool" t SET "homeLocationId" = l."id", "homeLocation" = l."name"
FROM "ToolLocation" l
WHERE l."teamId" = t."teamId" AND t."homeLocation" IS NOT NULL AND lower(l."name") = lower(btrim(t."homeLocation"));

-- ── Pack list lines ─────────────────────────────────────────────────────────────
UPDATE "PackListItem" SET "kind" = 'TOOL_GROUP' WHERE "toolGroupId" IS NOT NULL;

-- While a deploy builds, the previous version adds tool lines with only a name (see
-- 20261216120100_tool_group_compat): those are tool group lines too
CREATE OR REPLACE FUNCTION "pack_item_fill_group"() RETURNS trigger AS $$
BEGIN
  IF NEW."toolGroupId" IS NULL AND NEW."toolName" IS NOT NULL THEN
    SELECT "id" INTO NEW."toolGroupId" FROM "ToolGroup"
    WHERE "teamId" = NEW."teamId"
      AND lower("name") = lower(regexp_replace(regexp_replace(NEW."toolName", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'))
    LIMIT 1;
  END IF;
  IF NEW."toolGroupId" IS NOT NULL AND NEW."kind" = 'OTHER' AND NEW."label" IS NULL THEN
    NEW."kind" := 'TOOL_GROUP';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
