-- While a deploy builds, the previous version of the app keeps serving and doesn't know about tool
-- groups: it adds tools with only a name, and pack list lines with only a tool name. These triggers
-- file those under the group with that name (making the group if it's new), so nothing fails or goes
-- missing in that window. The app itself always sets the group. Dropped with the old columns in
-- release 2.

CREATE OR REPLACE FUNCTION "tool_fill_group"() RETURNS trigger AS $$
DECLARE
  clean TEXT;
  gid   TEXT;
BEGIN
  IF NEW."groupId" IS NOT NULL THEN RETURN NEW; END IF;
  clean := regexp_replace(regexp_replace(NEW."name", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g');
  SELECT "id" INTO gid FROM "ToolGroup" WHERE "teamId" = NEW."teamId" AND lower("name") = lower(clean) LIMIT 1;
  IF gid IS NULL THEN
    INSERT INTO "ToolGroup" ("id", "teamId", "name", "toolType", "requiresCertification", "certificationName", "maintenanceIntervalDays", "replacementCost", "updatedAt")
    VALUES (gen_random_uuid()::text, NEW."teamId", clean, NEW."toolType", NEW."requiresCertification", NEW."certificationName", NEW."maintenanceIntervalDays", NEW."replacementCost", CURRENT_TIMESTAMP)
    ON CONFLICT DO NOTHING;
    SELECT "id" INTO gid FROM "ToolGroup" WHERE "teamId" = NEW."teamId" AND lower("name") = lower(clean) LIMIT 1;
  ELSIF NOT NEW."retired" THEN
    UPDATE "ToolGroup" SET "archived" = false WHERE "id" = gid AND "archived";
  END IF;
  NEW."groupId" := gid;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Tool_fill_group" BEFORE INSERT ON "Tool"
FOR EACH ROW WHEN (NEW."groupId" IS NULL) EXECUTE FUNCTION "tool_fill_group"();

CREATE OR REPLACE FUNCTION "pack_item_fill_group"() RETURNS trigger AS $$
BEGIN
  IF NEW."toolGroupId" IS NULL AND NEW."toolName" IS NOT NULL THEN
    SELECT "id" INTO NEW."toolGroupId" FROM "ToolGroup"
    WHERE "teamId" = NEW."teamId"
      AND lower("name") = lower(regexp_replace(regexp_replace(NEW."toolName", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'))
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "PackListItem_fill_group" BEFORE INSERT OR UPDATE OF "toolName" ON "PackListItem"
FOR EACH ROW EXECUTE FUNCTION "pack_item_fill_group"();
