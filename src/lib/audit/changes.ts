// Change history for orders, tasks, projects, meetings, members, expense claims, broadcasts and the budget. Server-only.
//
// A Prisma client extension (applied in src/lib/prisma.ts) watches every create, update and
// delete on the models below and writes a ChangeLog row: who, which order/task/meeting, and
// each watched field from → to, formatted for display. Because it sits in the client, every
// path is covered — server actions, the order workflow, Discord commands and background jobs.
//
// Who made the change: runAs(userId, fn) in src/lib/request-user.ts when the caller knows (Discord commands); otherwise
// the signed-in user of the current request; otherwise nobody (shown as "System").
//
// Reads of the "before" state and the log writes use the plain client, outside any
// transaction the change is part of, so they never hold up its locks. A change to a row the
// same transaction created can't be seen from there and isn't logged — the "created" entry
// (or none, for rows made together with a new season) covers it.

import { Prisma, type PrismaClient } from "@/generated/prisma";
import { STATUS_CONFIG, PRIORITY_CONFIG, SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";
import { statusLabel } from "@/lib/procurement-helpers";
import { DESTINATION_LABELS, ITEM_STATUS_INFO, IMPORTANCE_OPTIONS, itemRef } from "@/lib/orders/constants";
import { BUDGET_CATEGORY_LABELS } from "@/lib/budget-categories";
import { ROLE_LABELS } from "@/lib/rbac";
import { FUNDING_TYPE_LABELS } from "@/lib/funding";
import { HEALTH_CONFIG } from "@/lib/projects";
import { requestUser } from "@/lib/request-user";

import type { EntityType, FieldChange } from "./changes-types";
export type { EntityType, FieldChange };

/** How long change history is kept (the hourly job removes older rows) */
export const CHANGE_LOG_DAYS = 365;

// ── What is watched, and how values are shown ───────────────────────────────

type Kind =
  | "text" | "long" | "date" | "money" | "number" | "bool" | "time"
  | { enum: Record<string, string> }
  /** A list of values, each shown by its label (a broadcast's recipients) */
  | { list: Record<string, string> }
  /** An id, shown by the name of the robot, person, project or tool group it points at */
  | "robot" | "user" | "project" | "toolGroup"
  /** Never shown — only that it was set or changed (passwords) */
  | "secret"
  /** A date that means "yes since then" (cleared to volunteer) */
  | "since"
  /** A date that means "done since then"; empty is "Open" (a project marked done) */
  | "done";

/** Kinds whose value is an id to look up by name */
const NAMED = ["robot", "user", "project", "toolGroup"] as const;
type Named = (typeof NAMED)[number];
const isNamed = (kind: Kind): kind is Named => (NAMED as readonly unknown[]).includes(kind);

const labels = (opts: readonly { value: string; label: string }[]) => Object.fromEntries(opts.map((o) => [o.value, o.label]));
const ORDER_STATUS = Object.fromEntries(
  (["DRAFT", "SUBMITTED", "APPROVED", "DENIED", "ORDERED", "PARTIAL_RECEIVED", "RECEIVED", "CANCELLED"] as const)
    .map((k) => { const s = statusLabel(k); return [k, s.charAt(0) + s.slice(1).toLowerCase()]; }),
);

interface Spec {
  entity: EntityType;
  fields: Record<string, { label: string; kind: Kind }>;
  /** Many-to-many lists, changed with set/connect/disconnect */
  lists?: Record<string, { label: string; of: "user" | "task" }>;
  /** Extra fields needed for the label, the team and the parent */
  select: Record<string, unknown>;
  teamOf: (row: Row) => string | undefined;
  /** The order/task/meeting the history belongs to */
  idOf: (row: Row) => string;
  labelOf: (row: Row) => string;
  /** Rows that belong to something else (an item → its order): the field name is prefixed */
  part?: (row: Row) => string;
  skip?: (row: Row) => boolean;
  /** Parent lookup for creates (the row itself can't be read yet) */
  parent: { key: string; find: (base: PrismaClient, id: string) => Promise<Row | null> };
  /** A part's own wording when it's added or removed (a member's role) */
  partChange?: (row: Row, added: boolean) => FieldChange;
  /** An update that erases the record's personal details (a member deleted, keeping history) */
  erases?: (data: Row) => boolean;
  /** Personal fields scrubbed from the history once the record is erased or deleted */
  personal?: string[];
  /** The "created" entry lists what it was created with (a broadcast: what was sent, to whom) */
  detailOnCreate?: boolean;
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const seasonTeam = { season: { select: { teamId: true } } };
const findSeason = (base: PrismaClient, id: string) => base.season.findUnique({ where: { id }, select: { teamId: true } }).then((s) => (s ? { season: s } : null));
const findOrder = (base: PrismaClient, id: string) =>
  base.purchaseRequest.findUnique({ where: { id }, select: { id: true, title: true, season: { select: { teamId: true } } } }).then((r) => (r ? { requestId: r.id, request: r } : null));

// The budget: one history per season's budget, with its categories, funding and logged expenses as parts
const budgetOf = { budget: { select: { id: true, season: { select: { teamId: true, name: true } } } } };
const findBudget = (base: PrismaClient, id: string) =>
  base.budget.findUnique({ where: { id }, select: { id: true, season: { select: { teamId: true, name: true } } } }).then((b) => (b ? { budgetId: b.id, budget: b } : null));
const budgetLabel = (season: Row | undefined) => `Budget${season?.name ? ` — ${season.name}` : ""}`;
const FUNDING_STATUS: Record<string, string> = { PLEDGED: "Pledged", PARTIAL: "Partly received", RECEIVED: "Received" };
const money = (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`;
/** Budget parts: what was added or removed, in one line */
function budgetPart(what: (r: Row) => string) {
  return (r: Row, added: boolean): FieldChange => ({ field: "", from: added ? EMPTY : what(r), to: added ? what(r) : "removed" });
}

const ITEM_FIELDS: Spec["fields"] = {
  name:             { label: "Name",            kind: "text" },
  partNumber:       { label: "Part number",     kind: "text" },
  vendorName:       { label: "Vendor",          kind: "text" },
  vendorProductUrl: { label: "Link",            kind: "text" },
  quantity:         { label: "Quantity",        kind: "number" },
  unitCost:         { label: "Unit price",      kind: "money" },
  budgetCategory:   { label: "Budget category", kind: { enum: BUDGET_CATEGORY_LABELS } },
  destination:      { label: "When it arrives", kind: { enum: DESTINATION_LABELS } },
  toolGroupId:      { label: "Tool group",      kind: "toolGroup" },
  subTeam:          { label: "Sub-team",        kind: { enum: labels(SUBTEAM_OPTIONS) } },
  importance:       { label: "Importance",      kind: { enum: labels(IMPORTANCE_OPTIONS) } },
  reasoning:        { label: "Why it's needed", kind: "long" },
  notes:            { label: "Notes",           kind: "long" },
  status:           { label: "Status",          kind: { enum: Object.fromEntries(Object.entries(ITEM_STATUS_INFO).map(([k, v]) => [k, v.label])) } },
};

const SPECS: Record<string, Spec> = {
  task: {
    entity: "task",
    fields: {
      name:           { label: "Name",            kind: "text" },
      details:        { label: "Details",         kind: "long" },
      status:         { label: "Status",          kind: { enum: Object.fromEntries(Object.entries(STATUS_CONFIG).map(([k, v]) => [k, v.label])) } },
      priority:       { label: "Priority",        kind: { enum: Object.fromEntries(Object.entries(PRIORITY_CONFIG).map(([k, v]) => [k, v.label])) } },
      subTeam:        { label: "Sub-team",        kind: { enum: labels(SUBTEAM_OPTIONS) } },
      robotId:        { label: "Robot",           kind: "robot" },
      projectId:      { label: "Project",         kind: "project" },
      startDate:      { label: "Start",           kind: "date" },
      dueDate:        { label: "Due",             kind: "date" },
      autoSchedule:   { label: "Follows prerequisites", kind: "bool" },
      durationDays:   { label: "Length (days)",   kind: "number" },
      lagDays:        { label: "Days after prerequisites", kind: "number" },
      estimatedHours: { label: "Estimated hours", kind: "number" },
      actualHours:    { label: "Actual hours",    kind: "number" },
      blockersNotes:  { label: "Blockers",        kind: "long" },
      isMilestone:    { label: "Milestone",       kind: "bool" },
    },
    lists: {
      assignees:     { label: "Assigned to", of: "user" },
      prerequisites: { label: "Depends on",  of: "task" },
    },
    select: { id: true, name: true, isTemplateTask: true, ...seasonTeam },
    teamOf: (r) => r.season?.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => r.name,
    skip: (r) => !!r.isTemplateTask,
    parent: { key: "seasonId", find: findSeason },
  },
  // When it was last asked about or who set the status isn't watched (the status itself is)
  project: {
    entity: "project",
    fields: {
      name:        { label: "Name",        kind: "text" },
      details:     { label: "Details",     kind: "long" },
      subTeam:     { label: "Sub-team",    kind: { enum: labels(SUBTEAM_OPTIONS) } },
      robotId:     { label: "Robot",       kind: "robot" },
      ownerId:     { label: "Owner",       kind: "user" },
      startDate:   { label: "Start",       kind: "date" },
      dueDate:     { label: "Due",         kind: "date" },
      health:      { label: "Status",      kind: { enum: Object.fromEntries(Object.entries(HEALTH_CONFIG).map(([k, v]) => [k, v.label])) } },
      healthNote:  { label: "Status note", kind: "long" },
      completedAt: { label: "Completion",  kind: "done" },
    },
    select: { id: true, name: true, ...seasonTeam },
    teamOf: (r) => r.season?.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => r.name,
    parent: { key: "seasonId", find: findSeason },
  },
  meeting: {
    entity: "meeting",
    fields: {
      date:         { label: "Date",          kind: "date" },
      startTime:    { label: "Start",         kind: "time" },
      endTime:      { label: "End",           kind: "time" },
      title:        { label: "Title",         kind: "text" },
      notes:        { label: "Notes",         kind: "long" },
      cancelled:    { label: "Canceled",      kind: "bool" },
      cancelReason: { label: "Cancel reason", kind: "text" },
    },
    select: { id: true, title: true, date: true, ...seasonTeam },
    teamOf: (r) => r.season?.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => `${r.title || "Meeting"} (${fmtDate(r.date)})`,
    parent: { key: "seasonId", find: findSeason },
  },
  purchaseRequest: {
    entity: "order",
    fields: {
      title:          { label: "Name",            kind: "text" },
      status:         { label: "Status",          kind: { enum: ORDER_STATUS } },
      priority:       { label: "Importance",      kind: { enum: labels(IMPORTANCE_OPTIONS) } },
      budgetCategory: { label: "Budget category", kind: { enum: BUDGET_CATEGORY_LABELS } },
      justification:  { label: "Reason",          kind: "long" },
      approvalNotes:  { label: "Approval note",   kind: "long" },
      actualTotal:    { label: "Actual total",    kind: "money" },
    },
    select: { id: true, title: true, ...seasonTeam },
    teamOf: (r) => r.season?.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => r.title,
    parent: { key: "seasonId", find: findSeason },
  },
  purchaseLineItem: {
    entity: "order",
    fields: ITEM_FIELDS,
    select: { id: true, name: true, orderNumber: true, requestId: true, request: { select: { title: true, season: { select: { teamId: true } } } } },
    teamOf: (r) => r.request?.season?.teamId,
    idOf: (r) => r.requestId,
    labelOf: (r) => r.request?.title ?? "Order",
    part: (r) => `${r.orderNumber ? itemRef(r as { id: string; orderNumber: number }) + " " : ""}${r.name ?? "Item"}`,
    parent: { key: "requestId", find: findOrder },
  },
  user: {
    entity: "member",
    fields: {
      name:                  { label: "Name",          kind: "text" },
      email:                 { label: "Email",         kind: "text" },
      phone:                 { label: "Phone",         kind: "text" },
      status:                { label: "Account",       kind: { enum: { PENDING: "Waiting for approval", ACTIVE: "Active", SUSPENDED: "Suspended", DENIED: "Denied" } } },
      password:              { label: "Password",      kind: "secret" },
      volunteerClearedAt:    { label: "Cleared to volunteer", kind: "since" },
      volunteerClearedUntil: { label: "Volunteer clearance ends", kind: "date" },
      isSuperAdmin:          { label: "Super admin",   kind: "bool" },
    },
    select: { id: true, name: true, teamId: true },
    teamOf: (r) => r.teamId ?? undefined,
    idOf: (r) => r.id,
    labelOf: (r) => r.name,
    parent: { key: "teamId", find: (base, id) => base.team.findUnique({ where: { id }, select: { id: true } }).then((t) => (t ? { teamId: t.id } : null)) },
    erases: (data) => !!data.deletedAt,
    personal: ["Name", "Email", "Phone"],
  },
  userRole: {
    entity: "member",
    fields: { role: { label: "Role", kind: { enum: ROLE_LABELS } } },
    select: { id: true, userId: true, user: { select: { name: true, teamId: true } } },
    teamOf: (r) => r.user?.teamId ?? undefined,
    idOf: (r) => r.userId,
    labelOf: (r) => r.user?.name ?? "Member",
    part: () => "Role",
    partChange: (r, added) => ({ field: "Role", from: added ? EMPTY : ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role, to: added ? ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role : EMPTY }),
    parent: { key: "userId", find: (base, id) => base.user.findUnique({ where: { id }, select: { name: true, teamId: true } }).then((u) => (u ? { userId: id, user: u } : null)) },
  },
  expenseClaim: {
    entity: "expense",
    fields: {
      status:           { label: "Status",          kind: { enum: { SUBMITTED: "Waiting for review", APPROVED: "Approved", DENIED: "Denied", PAID: "Paid", WITHDRAWN: "Withdrawn" } } },
      amount:           { label: "Amount",          kind: "money" },
      expenseDate:      { label: "Date",            kind: "date" },
      description:      { label: "Description",     kind: "text" },
      vendor:           { label: "Vendor",          kind: "text" },
      reimbursement:    { label: "Pay back the submitter", kind: "bool" },
      reviewNote:       { label: "Review note",     kind: "long" },
      paymentMethod:    { label: "Paid by",         kind: "text" },
      paymentReference: { label: "Payment reference", kind: "text" },
      paidAt:           { label: "Paid on",         kind: "date" },
    },
    select: { id: true, teamId: true, description: true, amount: true },
    teamOf: (r) => r.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => `${r.description} ($${Number(r.amount ?? 0).toFixed(2)})`,
    parent: { key: "teamId", find: (base, id) => base.team.findUnique({ where: { id }, select: { id: true } }).then((t) => (t ? { teamId: t.id } : null)) },
  },
  broadcast: {
    entity: "broadcast",
    fields: {
      title:       { label: "Title",            kind: "text" },
      body:        { label: "Message",          kind: "long" },
      groups:      { label: "In the app to",    kind: { list: { students: "Team Members", parents: "Parents", mentors: "Mentors" } } },
      emailGroups: { label: "Emailed to",       kind: { list: { students: "Team Members", parents: "Parents", mentors: "Mentors" } } },
      discord:     { label: "Posted on Discord", kind: { list: { STUDENT: "Student server", PARENT: "Parent server" } } },
    },
    select: { id: true, teamId: true, title: true },
    teamOf: (r) => r.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => `📣 ${r.title}`,
    detailOnCreate: true,
    parent: { key: "teamId", find: (base, id) => base.team.findUnique({ where: { id }, select: { id: true } }).then((t) => (t ? { teamId: t.id } : null)) },
  },
  budget: {
    entity: "budget",
    fields: {},
    select: { id: true, season: { select: { teamId: true, name: true } } },
    teamOf: (r) => r.season?.teamId,
    idOf: (r) => r.id,
    labelOf: (r) => budgetLabel(r.season),
    parent: { key: "seasonId", find: (base, id) => base.season.findUnique({ where: { id }, select: { teamId: true, name: true } }).then((s) => (s ? { season: s } : null)) },
  },
  budgetCategory: {
    entity: "budget",
    fields: {
      allocation: { label: "Allocation", kind: "money" },
      label:      { label: "Name",       kind: "text" },
      notUsed:    { label: "Not used",   kind: "bool" },
    },
    select: { id: true, label: true, budgetId: true, ...budgetOf },
    teamOf: (r) => r.budget?.season?.teamId,
    idOf: (r) => r.budgetId,
    labelOf: (r) => budgetLabel(r.budget?.season),
    part: (r) => `Category: ${r.label ?? "Category"}`,
    partChange: budgetPart((r) => `Category: ${r.label} (${money(r.allocation)})`),
    parent: { key: "budgetId", find: findBudget },
  },
  fundingSource: {
    entity: "budget",
    fields: {
      name:           { label: "Name",          kind: "text" },
      type:           { label: "Type",          kind: { enum: FUNDING_TYPE_LABELS } },
      amount:         { label: "Amount",        kind: "money" },
      status:         { label: "Status",        kind: { enum: FUNDING_STATUS } },
      receivedAmount: { label: "Received",      kind: "money" },
      receivedDate:   { label: "Received on",   kind: "date" },
      notes:          { label: "Notes",         kind: "long" },
    },
    select: { id: true, name: true, budgetId: true, ...budgetOf },
    teamOf: (r) => r.budget?.season?.teamId,
    idOf: (r) => r.budgetId,
    labelOf: (r) => budgetLabel(r.budget?.season),
    part: (r) => `Funding: ${r.name ?? "Funding"}`,
    partChange: budgetPart((r) => `Funding: ${r.name} — ${money(r.amount)} ${(FUNDING_STATUS[r.status ?? "PLEDGED"] ?? "").toLowerCase()} (${FUNDING_TYPE_LABELS[r.type] ?? r.type})`),
    parent: { key: "budgetId", find: findBudget },
  },
  expense: {
    entity: "budget",
    fields: {
      date:          { label: "Date",        kind: "date" },
      amount:        { label: "Amount",      kind: "money" },
      vendor:        { label: "Vendor",      kind: "text" },
      description:   { label: "Description", kind: "text" },
      paymentMethod: { label: "Paid with",   kind: "text" },
    },
    select: { id: true, description: true, budgetId: true, purchaseRequestId: true, isCommitment: true, ...budgetOf },
    teamOf: (r) => r.budget?.season?.teamId,
    idOf: (r) => r.budgetId,
    labelOf: (r) => budgetLabel(r.budget?.season),
    part: (r) => `Expense: ${r.description ?? "Expense"}`,
    partChange: budgetPart((r) => `Expense: ${r.description} — ${money(r.amount)} on ${fmtDate(r.date)}${r.vendor ? ` (${r.vendor})` : ""}`),
    // Orders record (and re-record) their own spending — the order's history covers it
    skip: (r) => !!r.purchaseRequestId || !!r.isCommitment,
    parent: { key: "budgetId", find: findBudget },
  },
  orderVendorCharge: {
    entity: "order",
    fields: {
      tax:      { label: "Tax",      kind: "money" },
      shipping: { label: "Shipping", kind: "money" },
      vendorOrderNumber: { label: "Vendor order #", kind: "text" },
    },
    select: { id: true, vendorName: true, vendorOrderNumber: true, requestId: true, request: { select: { title: true, season: { select: { teamId: true } } } } },
    teamOf: (r) => r.request?.season?.teamId,
    idOf: (r) => r.requestId,
    labelOf: (r) => r.request?.title ?? "Order",
    part: (r) => `${r.vendorName || "No vendor"}${r.vendorOrderNumber ? ` (order #${r.vendorOrderNumber})` : ""}`,
    parent: { key: "requestId", find: findOrder },
  },
};

function fmtDate(d: unknown): string {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(String(d));
  if (Number.isNaN(date.getTime())) return "—";
  // Calendar dates are stored at UTC midnight
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const EMPTY = "—";
function show(kind: Kind, v: unknown, names: Map<string, string>): string {
  if (typeof kind === "object" && "list" in kind) {
    const items = (Array.isArray(v) ? v : []).map((x) => kind.list[String(x)] ?? String(x));
    return items.length ? items.join(", ") : EMPTY;
  }
  if (kind === "done") return v ? `Done (since ${fmtDate(v)})` : "Open";
  if (v === null || v === undefined || v === "") return EMPTY;
  if (typeof kind === "object") return kind.enum[String(v)] ?? String(v);
  switch (kind) {
    case "date":   return fmtDate(v);
    case "money":  return `$${Number(v).toFixed(2)}`;
    case "number": return String(Math.round(Number(v) * 100) / 100);
    case "bool":   return v ? "Yes" : "No";
    case "robot":  return names.get(String(v)) ?? "a robot";
    case "user":   return names.get(String(v)) ?? "someone";
    case "project": return names.get(String(v)) ?? "a project";
    case "toolGroup": return names.get(String(v)) ?? "a tool group";
    case "secret": return "set";
    case "since":  return `Yes (since ${fmtDate(v)})`;
    case "time": {
      const [h, m] = String(v).split(":").map(Number);
      if (Number.isNaN(h)) return String(v);
      return `${((h + 11) % 12) + 1}:${String(m ?? 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    }
    case "long": {
      const s = String(v).replace(/\s+/g, " ").trim();
      return s.length > 160 ? s.slice(0, 157) + "…" : s;
    }
    default: return String(v).slice(0, 300);
  }
}

/** A field's new value from update data, or undefined when it isn't being set */
function newValue(data: Row, field: string): { value: unknown } | undefined {
  // robotId, ownerId, projectId: also set through the relation (robot: { connect })
  const rel = field.endsWith("Id") ? data[field.slice(0, -2)] : undefined;
  if (rel && typeof rel === "object") {
    if (rel.disconnect) return { value: null };
    if (rel.connect?.id) return { value: rel.connect.id };
  }
  if (!(field in data)) return undefined;
  const v = data[field];
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("set" in v) return { value: v.set };
    return undefined; // increment etc. — not used on watched fields
  }
  return { value: v };
}

/** A list's ids after an update's set/connect/disconnect */
function newList(op: unknown, before: string[]): string[] | undefined {
  if (!op || typeof op !== "object") return undefined;
  const o = op as Row;
  const ids = (x: unknown) => (Array.isArray(x) ? x : x ? [x] : []).map((y: Row) => y.id).filter(Boolean) as string[];
  if ("set" in o) return ids(o.set);
  let out = [...before];
  if ("connect" in o) out = [...new Set([...out, ...ids(o.connect)])];
  if ("disconnect" in o) { const gone = new Set(ids(o.disconnect)); out = out.filter((id) => !gone.has(id)); }
  return out;
}

// ── Working out the changes ─────────────────────────────────────────────────

interface Entry {
  teamId: string; entityType: EntityType; entityId: string | null; entityLabel: string;
  action: "created" | "updated" | "deleted"; changes: FieldChange[];
}

interface Ids { user: Set<string>; task: Set<string>; robot: Set<string>; project: Set<string>; toolGroup: Set<string> }

async function lookupNames(base: PrismaClient, ids: Ids): Promise<Map<string, string>> {
  const sel = { id: true, name: true } as const;
  const where = (s: Set<string>) => ({ id: { in: [...s] } });
  const [u, t, r, p, g] = await Promise.all([
    ids.user.size ? base.user.findMany({ where: where(ids.user), select: sel }) : [],
    ids.task.size ? base.task.findMany({ where: where(ids.task), select: sel }) : [],
    ids.robot.size ? base.robot.findMany({ where: where(ids.robot), select: sel }) : [],
    ids.project.size ? base.project.findMany({ where: where(ids.project), select: sel }) : [],
    ids.toolGroup.size ? base.toolGroup.findMany({ where: where(ids.toolGroup), select: sel }) : [],
  ]);
  return new Map([...u, ...t, ...r, ...p, ...g].map((x) => [x.id, x.name]));
}

function beforeSelect(spec: Spec) {
  const sel: Row = { ...spec.select };
  for (const f of Object.keys(spec.fields)) sel[f] = true;
  for (const l of Object.keys(spec.lists ?? {})) sel[l] = { select: { id: true } };
  return sel;
}

async function diffRows(base: PrismaClient, spec: Spec, rows: Row[], data: Row): Promise<Entry[]> {
  // Names for robots, people, projects and lists, before and after
  const ids: Ids = { user: new Set(), task: new Set(), robot: new Set(), project: new Set(), toolGroup: new Set() };
  const after = rows.map((row) => {
    const lists: Record<string, { from: string[]; to: string[] }> = {};
    for (const [l, def] of Object.entries(spec.lists ?? {})) {
      const from = (row[l] ?? []).map((x: Row) => x.id);
      const to = newList(data[l], from);
      if (!to) continue;
      lists[l] = { from, to };
      for (const id of [...from, ...to]) ids[def.of].add(id);
    }
    return lists;
  });
  for (const [f, def] of Object.entries(spec.fields)) {
    if (!isNamed(def.kind)) continue;
    const nv = newValue(data, f);
    if (!nv) continue;
    for (const row of rows) if (row[f]) ids[def.kind].add(String(row[f]));
    if (nv.value) ids[def.kind].add(String(nv.value));
  }
  const names = await lookupNames(base, ids);

  const out: Entry[] = [];
  rows.forEach((row, i) => {
    const teamId = spec.teamOf(row);
    if (!teamId || spec.skip?.(row)) return;
    // Erased (a member deleted, history kept): one entry, none of the personal details
    if (spec.erases?.(data)) {
      out.push({ teamId, entityType: spec.entity, entityId: spec.idOf(row), entityLabel: ERASED, action: "deleted", changes: [{ field: "Account", from: "Member", to: "Deleted — personal details erased" }] });
      return;
    }
    const changes: FieldChange[] = [];
    const prefix = spec.part ? `${spec.part(row)} — ` : "";
    for (const [f, def] of Object.entries(spec.fields)) {
      const nv = newValue(data, f);
      if (!nv) continue;
      let from = show(def.kind, row[f], names), to = show(def.kind, nv.value, names);
      // Long text: compare the full values, show a shortened version. Secrets: compare, never show
      const same = def.kind === "long" ? String(row[f] ?? "").trim() === String(nv.value ?? "").trim()
        : def.kind === "secret" ? (row[f] ?? null) === (nv.value ?? null)
        : from === to;
      if (def.kind === "secret" && !same && from !== EMPTY && to !== EMPTY) { from = "set"; to = "changed"; }
      if (!same) changes.push({ field: prefix + def.label, from, to });
    }
    for (const [l, { from, to }] of Object.entries(after[i])) {
      const a = [...from].sort().join(), b = [...to].sort().join();
      if (a === b) continue;
      const list = (ids: string[]) => ids.map((id) => names.get(id) ?? "someone").join(", ") || EMPTY;
      changes.push({ field: prefix + spec.lists![l].label, from: list(from), to: list(to) });
    }
    if (changes.length) out.push({ teamId, entityType: spec.entity, entityId: spec.idOf(row), entityLabel: spec.labelOf(row), action: "updated", changes });
  });
  return out;
}

/** Created or deleted rows. Parts (items, vendor charges) show as a change to their order. */
function lifecycle(spec: Spec, row: Row, action: "created" | "deleted"): Entry | null {
  const teamId = spec.teamOf(row);
  if (!teamId || spec.skip?.(row)) return null;
  if (!spec.part) {
    const changes = spec.detailOnCreate && action === "created"
      ? Object.entries(spec.fields)
          .map(([f, def]) => ({ field: def.label, from: EMPTY, to: show(def.kind, row[f], new Map()) }))
          .filter((c) => c.to !== EMPTY)
      : [];
    return { teamId, entityType: spec.entity, entityId: spec.idOf(row), entityLabel: spec.labelOf(row), action, changes };
  }
  const added = action === "created";
  let changes: FieldChange[];
  if (spec.partChange) {
    const c = spec.partChange(row, added);
    // Budget parts: "Funding: Acme — $500 pledged" added / removed
    changes = [c.field ? c : added ? { field: "Added", from: EMPTY, to: c.to } : { field: "Removed", from: c.from, to: EMPTY }];
  } else if ("tax" in spec.fields) {
    // A vendor's tax, shipping and order number: each one that was set appears or goes
    changes = Object.entries(spec.fields)
      .filter(([f, def]) => (def.kind === "money" ? Number(row[f]) > 0 : !!row[f]))
      .map(([f, def]) => {
        const v = show(def.kind, row[f], new Map());
        return { field: `${spec.part!(row)} — ${def.label}`, from: added ? EMPTY : v, to: added ? v : EMPTY };
      });
  } else {
    const what = row.quantity ? ` (${row.quantity}${row.unitCost ? ` × $${Number(row.unitCost).toFixed(2)}` : ""})` : "";
    changes = [{ field: spec.part!(row), from: added ? EMPTY : "on the order", to: added ? `added${what}` : "removed" }];
  }
  return changes.length ? { teamId, entityType: spec.entity, entityId: spec.idOf(row), entityLabel: spec.labelOf(row), action: "updated", changes } : null;
}

const ERASED = "Former member";

/** A member was deleted: their name and contact details leave their history too */
async function scrub(base: PrismaClient, spec: Spec, entityId: string) {
  const rows = await base.changeLog.findMany({ where: { entityType: spec.entity, entityId }, select: { id: true, changes: true } });
  for (const r of rows) {
    const changes = (Array.isArray(r.changes) ? r.changes : []) as unknown as FieldChange[];
    const clean = changes.map((c) => (spec.personal?.includes(c.field) ? { ...c, from: c.from === EMPTY ? EMPTY : "(erased)", to: c.to === EMPTY ? EMPTY : "(erased)" } : c));
    await base.changeLog.update({ where: { id: r.id }, data: { entityLabel: ERASED, changes: clean as unknown as Prisma.InputJsonValue } });
  }
}

async function write(base: PrismaClient, entries: Entry[]) {
  if (!entries.length) return;
  const actorId = (await requestUser(base))?.id ?? null;
  await base.changeLog.createMany({
    data: entries.map((e) => ({ ...e, changes: e.changes as unknown as Prisma.InputJsonValue, actorId })),
  });
}

/** Never let history keeping break the change itself */
async function safely(what: string, fn: () => Promise<void>) {
  try { await fn(); } catch (e) { console.error(`[change-log] ${what}:`, e); }
}

// ── The extension ───────────────────────────────────────────────────────────

/** Wraps a client so changes to orders, tasks and meetings are recorded */
export function withChangeLog(base: PrismaClient) {
  const handlers = Object.fromEntries(Object.entries(SPECS).map(([model, spec]) => {
    const delegate = () => (base as unknown as Record<string, Row>)[model];
    const sel = beforeSelect(spec);

    return [model, {
      async create({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        const result = await query(args);
        await safely(`${model}.create`, async () => {
          const data = args.data as Row;
          const parentId = data[spec.parent.key] ?? data[spec.parent.key.replace(/Id$/, "")]?.connect?.id;
          const parent = parentId ? await spec.parent.find(base, parentId) : null;
          if (!parent) return; // Parent made in the same transaction (e.g. a new season's tasks)
          const row = { ...data, ...parent, id: result?.id, [spec.parent.key]: parentId };
          const e = lifecycle(spec, row, "created");
          if (e) await write(base, [e]);
        });
        return result;
      },
      async createMany({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        const result = await query(args);
        await safely(`${model}.createMany`, async () => {
          // One summary per parent (e.g. "12 meetings added" when the schedule is regenerated)
          const rows = (Array.isArray(args.data) ? args.data : [args.data]) as Row[];
          const byParent = new Map<string, Row[]>();
          for (const r of rows) if (r[spec.parent.key]) byParent.set(r[spec.parent.key], [...(byParent.get(r[spec.parent.key]) ?? []), r]);
          const entries: Entry[] = [];
          for (const [pid, list] of byParent) {
            const parent = await spec.parent.find(base, pid);
            if (!parent) continue;
            if (spec.part) {
              for (const r of list) { const e = lifecycle(spec, { ...r, ...parent }, "created"); if (e) entries.push(e); }
              entries.splice(0, entries.length, ...merge(entries));
            } else {
              const teamId = spec.teamOf(parent);
              const live = list.filter((r) => !spec.skip?.(r));
              if (teamId && live.length) entries.push({ teamId, entityType: spec.entity, entityId: null, entityLabel: `${live.length} ${spec.entity}${live.length === 1 ? "" : "s"}`, action: "created", changes: [] });
            }
          }
          await write(base, entries);
        });
        return result;
      },
      async update({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        let before: Row | null = null;
        await safely(`${model}.update (before)`, async () => { before = await delegate().findUnique({ where: args.where, select: sel }); });
        const result = await query(args);
        if (before) await safely(`${model}.update`, async () => {
          await write(base, await diffRows(base, spec, [before!], args.data));
          if (spec.erases?.(args.data)) await scrub(base, spec, spec.idOf(before!));
        });
        return result;
      },
      async updateMany({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        let before: Row[] = [];
        await safely(`${model}.updateMany (before)`, async () => { before = await delegate().findMany({ where: args.where, select: sel, take: 500 }); });
        const result = await query(args);
        if (before.length) await safely(`${model}.updateMany`, async () => write(base, merge(await diffRows(base, spec, before, args.data))));
        return result;
      },
      async upsert({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        let before: Row | null = null;
        await safely(`${model}.upsert (before)`, async () => { before = await delegate().findUnique({ where: args.where, select: sel }); });
        const result = await query(args);
        await safely(`${model}.upsert`, async () => {
          if (before) return write(base, await diffRows(base, spec, [before], args.update));
          const parentId = args.create?.[spec.parent.key];
          const parent = parentId ? await spec.parent.find(base, parentId) : null;
          const e = parent ? lifecycle(spec, { ...args.create, ...parent, id: result?.id }, "created") : null;
          if (e) await write(base, [e]);
        });
        return result;
      },
      async delete({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        let before: Row | null = null;
        await safely(`${model}.delete (before)`, async () => { before = await delegate().findUnique({ where: args.where, select: sel }); });
        const result = await query(args);
        if (before) await safely(`${model}.delete`, async () => {
          const e = lifecycle(spec, before!, "deleted");
          if (e && spec.personal) e.entityLabel = ERASED;
          if (e) await write(base, [e]);
          if (spec.personal) await scrub(base, spec, spec.idOf(before!));
        });
        return result;
      },
      async deleteMany({ args, query }: { args: Row; query: (a: Row) => Promise<Row> }) {
        let before: Row[] = [];
        await safely(`${model}.deleteMany (before)`, async () => { before = await delegate().findMany({ where: args.where, select: sel, take: 500 }); });
        const result = await query(args);
        await safely(`${model}.deleteMany`, async () => {
          const live = before.filter((r) => spec.teamOf(r) && !spec.skip?.(r));
          if (spec.part || live.length <= 5) {
            return write(base, merge(live.map((r) => lifecycle(spec, r, "deleted")).filter((e): e is Entry => !!e)));
          }
          // Many at once (the schedule regenerated): one summary per team
          const teams = new Map<string, number>();
          for (const r of live) teams.set(spec.teamOf(r)!, (teams.get(spec.teamOf(r)!) ?? 0) + 1);
          await write(base, [...teams].map(([teamId, n]) => ({ teamId, entityType: spec.entity, entityId: null, entityLabel: `${n} ${spec.entity}s`, action: "deleted" as const, changes: [] })));
        });
        return result;
      },
    }];
  }));

  return base.$extends({ name: "changeLog", query: handlers as never });
}

/** One entry per order when several of its items change at once */
function merge(entries: Entry[]): Entry[] {
  const out = new Map<string, Entry>();
  for (const e of entries) {
    const k = e.action === "updated" && e.entityId ? `${e.entityType}:${e.entityId}` : Math.random().toString();
    const had = out.get(k);
    if (had) had.changes.push(...e.changes); else out.set(k, { ...e, changes: [...e.changes] });
  }
  return [...out.values()];
}

/** The hourly job: history older than a year goes */
export async function pruneChangeLog(base: { changeLog: PrismaClient["changeLog"] }): Promise<number> {
  const cutoff = new Date(Date.now() - CHANGE_LOG_DAYS * 86_400_000);
  return (await base.changeLog.deleteMany({ where: { createdAt: { lt: cutoff } } })).count;
}
