-- Pack list lines are archived instead of deleted, so past packing keeps its checklist
ALTER TABLE "PackListItem" ADD COLUMN "archivedAt" TIMESTAMP(3);
