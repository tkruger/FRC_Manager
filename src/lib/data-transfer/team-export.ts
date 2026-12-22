// "Download team data" (Head Mentors): everything the team has in FRC Manager, as one zip. Server-only.
//
//   README.txt       what's in it
//   spreadsheets/    a CSV for each kind of record, every season. Next to each id column that points
//                    at something else (projectId) is its name (project)
//   photos/          every tool and inventory photo
//   receipts/        expense receipts
//   data.json        tools, locations, pack list and inventory in the format the test site imports
//                    (format.ts): the zip is a Data transfer zip with more in it
//
// Never included: passwords, sign-ins, the team's keys and email password, invite links, the access
// code and the calendar link's token.

import type { PrismaClient } from "@/generated/prisma";
import { csvCell } from "@/lib/csv";
import { loadExport, type ExtraFile, type PhotoSource } from "./export-server";

type Row = Record<string, unknown>;

/** Left out of every spreadsheet, whatever it's of */
const NEVER = new Set(["password", "sessionVersion", "calendarToken", "token", "tokenHash", "accessCode", "data", "thumb"]);

const isPlain = (v: unknown) => v === null || typeof v !== "object" || v instanceof Date || Array.isArray(v);
const cell = (v: unknown): unknown =>
  v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.map((x) => (typeof x === "object" && x ? JSON.stringify(x) : String(x))).join("; ") : v;

/** What a record is called, for the name columns */
const labelOf = (r: Row): string | null => {
  const v = r.displayName ?? r.title ?? r.name ?? r.label ?? r.partName ?? r.assetTag;
  return typeof v === "string" && v ? v : null;
};

function toCsv(rows: Row[], names: Map<string, string>): string {
  const cols: string[] = [];
  for (const k of Object.keys(rows[0] ?? {})) {
    if (NEVER.has(k) || !rows.every((r) => isPlain(r[k]))) continue;
    cols.push(k);
    // projectId → also "project"
    if (k !== "id" && k.endsWith("Id") && rows.some((r) => names.has(String(r[k])))) cols.push(`${k}\0`);
  }
  const head = cols.map((c) => (c.endsWith("\0") ? c.slice(0, -3) : c));
  const line = (cells: unknown[]) => cells.map(csvCell).join(",");
  // The BOM makes Excel read accents right
  return "﻿" + [line(head), ...rows.map((r) => line(cols.map((c) => (c.endsWith("\0") ? names.get(String(r[c.slice(0, -1)])) ?? "" : cell(r[c])))))].join("\r\n") + "\r\n";
}

/** Every kind of record, by spreadsheet name. Each query is limited to the team. */
async function loadTables(db: PrismaClient, teamId: string): Promise<[string, Row[]][]> {
  const season = { season: { teamId } }, user = { user: { teamId } };
  const users = (await db.user.findMany({
    where:   { teamId, deletedAt: null },
    orderBy: { name: "asc" },
    select:  {
      id: true, name: true, email: true, phone: true, status: true, subTeams: true, parentOf: true, registrationNote: true, timezone: true,
      volunteerClearedAt: true, volunteerClearedUntil: true, approvedAt: true, createdAt: true, roles: { select: { role: true } },
      children: { select: { student: { select: { name: true } } } },
    },
  })).map(({ roles, children, ...u }) => ({ ...u, roles: roles.map((r) => r.role as string), students: children.map((c) => c.student.name) }));
  const robots = await db.robot.findMany({ where: season });
  // Templates belong to whoever made them, deleted members too
  const makers = { in: (await db.user.findMany({ where: { teamId }, select: { id: true } })).map((u) => u.id) };
  const robotId = { in: robots.map((r) => r.id) };

  const at = { createdAt: "asc" } as const;
  const loads: [string, () => Promise<Row[]>][] = [
    ["seasons",                () => db.season.findMany({ where: { teamId }, orderBy: { startDate: "asc" } })],
    ["competitions",           () => db.competitionEvent.findMany({ where: season, orderBy: { startDate: "asc" } })],
    ["meetings",               () => db.meeting.findMany({ where: season, orderBy: { date: "asc" } })],
    ["meeting volunteers",     () => db.meetingVolunteer.findMany({ where: { meeting: season } })],
    ["projects",               () => db.project.findMany({ where: season, orderBy: at })],
    ["tasks",                  async () => (await db.task.findMany({ where: season, orderBy: at, include: { assignees: { select: { name: true } }, prerequisites: { select: { name: true } } } }))
      .map(({ assignees, prerequisites, ...t }) => ({ ...t, assignees: assignees.map((a) => a.name), prerequisites: prerequisites.map((p) => p.name) }))],
    ["robot parts (BOM)",      () => db.bomItem.findMany({ where: { robotId } })],
    ["robot weights",          () => db.weightSnapshot.findMany({ where: { robotId }, orderBy: at })],
    ["inspection checks",      async () => (await db.inspectionCheckItem.findMany({ where: { checklist: { robotId } }, include: { checklist: { select: { robotId: true, eventName: true } } } }))
      .map(({ checklist, ...i }) => ({ robotId: checklist.robotId, event: checklist.eventName, ...i }))],
    ["tool sub-categories",    () => db.toolSubcategory.findMany({ where: { teamId } })],
    ["tool groups",            () => db.toolGroup.findMany({ where: { teamId }, orderBy: { name: "asc" } })],
    ["tools",                  () => db.tool.findMany({ where: { teamId }, orderBy: { assetTag: "asc" } })],
    ["tool checkouts",         () => db.toolCheckout.findMany({ where: { tool: { teamId } }, orderBy: { checkedOutAt: "asc" } })],
    ["tool maintenance",       () => db.toolMaintenanceLog.findMany({ where: { tool: { teamId } }, orderBy: at })],
    ["locations",              () => db.toolLocation.findMany({ where: { teamId }, orderBy: { code: "asc" } })],
    ["pack list",              () => db.packListItem.findMany({ where: { teamId }, orderBy: { sortOrder: "asc" } })],
    ["packing sessions",       () => db.packSession.findMany({ where: { teamId }, orderBy: { startedAt: "asc" } })],
    ["packed items",           () => db.packEntry.findMany({ where: { session: { teamId } }, orderBy: { packedAt: "asc" } })],
    ["inventory sub-categories", () => db.inventorySubcategory.findMany({ where: { teamId } })],
    ["inventory",              () => db.baseInventoryItem.findMany({ where: season, orderBy: { name: "asc" } })],
    ["inventory in use",       () => db.inUseInventoryItem.findMany({ where: { baseItem: season } })],
    ["restock requests",       () => db.reorderRequest.findMany({ where: { baseItem: season }, orderBy: at })],
    ["vendors",                () => db.vendor.findMany({ where: { teamId }, orderBy: { name: "asc" } })],
    ["orders",                 () => db.purchaseRequest.findMany({ where: season, orderBy: { submittedAt: "asc" } })],
    ["order items",            () => db.purchaseLineItem.findMany({ where: { request: season }, orderBy: { orderNumber: "asc" } })],
    ["order tax and shipping", () => db.orderVendorCharge.findMany({ where: { request: season } })],
    ["order history",          () => db.purchaseRequestEvent.findMany({ where: { request: season }, orderBy: at })],
    ["order comments",         () => db.orderComment.findMany({ where: { request: season }, orderBy: at })],
    ["order drafts",           async () => (await db.orderDraft.findMany({ where: { teamId } })).map((d) => ({ ...d, items: JSON.stringify(d.items) }))],
    ["packages",               () => db.tracking.findMany({ where: { teamId }, orderBy: at })],
    ["budgets",                () => db.budget.findMany({ where: season })],
    ["budget categories",      () => db.budgetCategory.findMany({ where: { budget: season } })],
    ["funding",                () => db.fundingSource.findMany({ where: { budget: season } })],
    ["expenses",               () => db.expense.findMany({ where: { budget: season }, orderBy: { date: "asc" } })],
    ["expense claims",         () => db.expenseClaim.findMany({ where: { teamId }, orderBy: { expenseDate: "asc" } })],
    ["expense receipts",       async () => (await db.expenseReceipt.findMany({ where: { teamId, claimId: { not: null } }, select: { id: true, claimId: true, uploadedById: true, fileName: true, createdAt: true } }))
      .map((r) => ({ ...r, file: receiptPath(r) }))],
    ["safety reports",         () => db.safetyIncident.findMany({ where: { reportedBy: { teamId } }, orderBy: { incidentDate: "asc" } })],
    ["certifications",         () => db.userCertification.findMany({ where: user })],
    ["templates",              () => db.seasonTemplate.findMany({ where: { createdById: makers } })],
    ["template tasks",         () => db.templateTask.findMany({ where: { template: { createdById: makers } } })],
    ["broadcasts",             () => db.broadcast.findMany({ where: { teamId }, orderBy: at })],
    ["change history",         async () => (await db.changeLog.findMany({ where: { teamId }, orderBy: at })).map((c) => ({
      ...c, changes: ((Array.isArray(c.changes) ? c.changes : []) as { field: string; from: string; to: string }[]).map((x) => `${x.field}: ${x.from} → ${x.to}`),
    }))],
  ];
  const out: [string, Row[]][] = [["members", users], ["robots", robots]];
  // A few at a time, not forty connections at once
  for (let i = 0; i < loads.length; i += 5) {
    out.push(...await Promise.all(loads.slice(i, i + 5).map(async ([n, f]) => [n, await f()] as [string, Row[]])));
  }
  return out;
}

/** receipts/<id>-<file name> — ids keep two "receipt.jpg"s apart */
const receiptPath = (r: { id: string; fileName: string }) => `receipts/${r.id}-${r.fileName.replace(/[^\w.() -]+/g, "_").slice(0, 100)}`;

export async function loadTeamExport(db: PrismaClient, teamId: string) {
  const [{ data, sources }, tables] = await Promise.all([loadExport(db, teamId), loadTables(db, teamId)]);

  // Photos the test-site data doesn't mention: other seasons' inventory, and anything uploaded
  const all: Map<string, PhotoSource> = new Map(sources);
  for (const p of await db.storedPhoto.findMany({ where: { teamId }, select: { id: true } })) if (!all.has(p.id)) all.set(p.id, { kind: "stored", id: p.id });

  const names = new Map<string, string>();
  for (const [, rows] of tables) for (const r of rows) { const l = labelOf(r); if (l && typeof r.id === "string") names.set(r.id, l); }

  const filled = tables.filter(([, rows]) => rows.length > 0);
  const readme = [
    `FRC Manager: everything Team ${data.team.number} (${data.team.name}) has, as of ${data.exportedAt.slice(0, 16).replace("T", " ")} UTC.`, "",
    "spreadsheets/  Open in Excel, Google Sheets or Numbers. Times are UTC. Columns ending in Id link the",
    "               spreadsheets to each other; the column after one is its name.",
    "photos/        Tool and inventory photos. A tool's or item's image column ends in its photo's file name.",
    "receipts/      Expense receipts (see the file column in expense receipts.csv).",
    "data.json      Tools, locations, pack list and inventory, for importing on the FRC Manager test site.", "",
    "This has names, email addresses, phone numbers, safety reports and expense claims in it, many about",
    "students. Keep it somewhere only the people who need it can open, and delete it when you're done.", "",
    "Not included: passwords, integration keys, and invite and calendar links.", "",
    ...filled.map(([n, rows]) => `${n}.csv: ${rows.length}`), "",
  ].join("\r\n");

  async function* files(): AsyncGenerator<ExtraFile> {
    yield { path: "README.txt", text: readme };
    for (const [n, rows] of filled) yield { path: `spreadsheets/${n}.csv`, text: toCsv(rows, names) };
    const receipts = await db.expenseReceipt.findMany({ where: { teamId, claimId: { not: null } }, select: { id: true, fileName: true } });
    // One at a time: each can be a few MB
    for (const r of receipts) {
      const f = await db.expenseReceipt.findFirst({ where: { id: r.id, teamId }, select: { data: true } });
      if (f) yield { path: receiptPath(r), bytes: new Uint8Array(f.data) };
    }
  }
  return { data, sources: all, files };
}
