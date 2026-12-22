// The team statistics' shape and labels, shared by the server (platform-stats.ts) and the page.

export const PERIODS = [7, 30, 90, 365] as const;
export type Period = (typeof PERIODS)[number];

/** What people did, by part of the app */
export const AREAS = [
  { key: "task",      label: "Tasks" },
  { key: "project",   label: "Projects" },
  { key: "order",     label: "Orders" },
  { key: "tool",      label: "Tools" },
  { key: "inventory", label: "Inventory" },
  { key: "packing",   label: "Packing" },
  { key: "meeting",   label: "Meetings" },
  { key: "volunteer", label: "Volunteering" },
  { key: "member",    label: "Members" },
  { key: "budget",    label: "Budget" },
  { key: "expense",   label: "Expense claims" },
  { key: "safety",    label: "Safety reports" },
  { key: "broadcast", label: "Broadcasts" },
  { key: "other",     label: "Other" },
] as const;
export type Area = (typeof AREAS)[number]["key"];

export const RECORD_TYPES = [
  { key: "tasks",        label: "Tasks" },
  { key: "projects",     label: "Projects" },
  { key: "meetings",     label: "Meetings" },
  { key: "competitions", label: "Competitions" },
  { key: "seasons",      label: "Seasons" },
  { key: "robots",       label: "Robots" },
  { key: "orders",       label: "Orders" },
  { key: "orderItems",   label: "Order items" },
  { key: "vendors",      label: "Vendors" },
  { key: "toolGroups",   label: "Tool groups" },
  { key: "tools",        label: "Tools" },
  { key: "checkouts",    label: "Tool checkouts" },
  { key: "locations",    label: "Locations" },
  { key: "inventory",    label: "Inventory items" },
  { key: "packLines",    label: "Pack list lines" },
  { key: "packSessions", label: "Packing sessions" },
  { key: "bomItems",     label: "BOM items" },
  { key: "funding",      label: "Funding sources" },
  { key: "expenses",     label: "Expenses" },
  { key: "claims",       label: "Expense claims" },
  { key: "incidents",    label: "Safety reports" },
  { key: "certs",        label: "Certifications" },
  { key: "templates",    label: "Templates" },
  { key: "broadcasts",   label: "Broadcasts" },
  { key: "photos",       label: "Photos" },
] as const;
export type RecordKey = (typeof RECORD_TYPES)[number]["key"];

export interface TeamStats {
  number: number;
  name: string;
  joined: string;
  /** Approved members now */
  members: number;
  /** Members who did something or opened the app in the period, and in the one before it */
  active: number;
  activeBefore: number;
  actions: number;
  actionsBefore: number;
  /** Last day anyone did something or opened the app */
  last: string | null;
  storageBytes: number;
  /** Actions on each of the period's days */
  days: number[];
  areas: Record<Area, number>;
  records: Record<RecordKey, number>;
}

export interface StatsData {
  period: Period;
  dayKeys: string[];
  today: string;
  teams: TeamStats[];
  /** Since when opening the app has been recorded (null: not yet) */
  visitsSince: string | null;
}

export const perPerson = (n: number, t: { members: number }) => (t.members > 0 ? n / t.members : 0);

export function median(values: number[]): number {
  if (!values.length) return 0;
  const v = [...values].sort((a, b) => a - b), m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
