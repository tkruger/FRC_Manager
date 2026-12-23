// Notification topics users can subscribe to. Shared by server (delivery) and
// client (settings UI). Add a topic here and it shows up in everyone's settings.

export interface TopicDef {
  id:          string;
  group:       string;
  label:       string;
  description: string;
  /** Who actually receives it — shown in settings so people know why they get it */
  audience:    string;
  defaultInApp: boolean;
  defaultPush:  boolean;
  /** Can't be turned off in-app (e.g. account status) */
  required?:   boolean;
  /** Only shown to (and sent to) super admins */
  superAdminOnly?: boolean;
  /** Can also go by email (set = email-capable; the value is the default) */
  defaultEmail?: boolean;
  /** Only shown to adults who volunteer, or to volunteer coordinators */
  volunteers?: "adults" | "coordinators";
  /** Only shown to people who review expense claims (Treasurers, Head Mentors) */
  claimReviewers?: boolean;
}

export const TOPICS = [
  // Procurement
  {
    id: "purchase.action_needed", group: "Purchasing",
    label: "Orders waiting on you",
    description: "An order reaches a step you can act on (approve, order, receive).",
    audience: "Roles assigned to that step in the purchase workflow",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "purchase.reminders", group: "Purchasing",
    label: "Reminders until you act",
    description: "Repeats while an order is still waiting on you — daily for routine orders, every few hours for urgent and emergency ones.",
    audience: "Roles assigned to that step in the purchase workflow",
    defaultInApp: false, defaultPush: true,
  },
  {
    id: "purchase.my_requests", group: "Purchasing",
    label: "Updates on my orders",
    description: "Your order is approved, denied, ordered, delivered or canceled.",
    audience: "The person who submitted the order",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "purchase.changes", group: "Purchasing",
    label: "Changes to orders I'm part of",
    description: "Someone edits an order you placed, approved or are buying — what changed, item by item.",
    audience: "The person who placed the order and everyone who has worked on it",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "purchase.deliveries", group: "Purchasing",
    label: "Packages delivered",
    description: "The carrier delivers a package with items from an order you're part of — so someone can unpack it and mark it arrived. Needs the team's Track123 key.",
    audience: "The person who placed the order and everyone who has worked on it",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "purchase.draft_invites", group: "Purchasing",
    label: "Invited to a draft order",
    description: "Someone invites you to work on an order draft with them — add items, edit and submit it.",
    audience: "The person invited",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "purchase.comments", group: "Purchasing",
    label: "Comments on orders I'm part of",
    description: "Someone comments on an order you placed, approved, are buying or commented on — back orders, broken links, questions.",
    audience: "The person who placed the order and everyone who has worked on or commented on it",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },
  {
    id: "inventory.low_stock", group: "Purchasing",
    label: "Low stock",
    description: "An item falls to its minimum and is added to the order queue.",
    audience: "Roles chosen in the purchase workflow trigger",
    defaultInApp: true, defaultPush: false,
  },

  // Meetings
  {
    id: "meetings.reminder", group: "Meetings",
    label: "Meeting reminders",
    description: "The day before and an hour or two before each team meeting.",
    audience: "Everyone on the team",
    defaultInApp: false, defaultPush: true,
  },
  {
    id: "meetings.changes", group: "Meetings",
    label: "Meeting changes",
    description: "A meeting is added, moved, canceled or reinstated.",
    audience: "Everyone on the team",
    defaultInApp: true, defaultPush: true,
  },

  // Volunteers
  {
    id: "volunteers.shifts", group: "Volunteers",
    label: "My volunteer shifts",
    description: "You're asked to cover a meeting, your sign-up is confirmed or changed, and a reminder with the shift instructions the day before.",
    audience: "Adults cleared to volunteer",
    defaultInApp: true, defaultPush: true, defaultEmail: true, volunteers: "adults",
  },
  {
    id: "volunteers.coverage", group: "Volunteers",
    label: "Meetings short of adults",
    description: "A morning list of the next two weeks' meetings without enough confirmed adults, and when a volunteer drops out or declines.",
    audience: "Volunteer Coordinators (Head Mentors if the team has none)",
    defaultInApp: true, defaultPush: true, defaultEmail: true, volunteers: "coordinators",
  },

  // Expenses
  {
    id: "expenses.review", group: "Expenses",
    label: "Expense claims to review",
    description: "Someone submits an expense or asks to be paid back.",
    audience: "Treasurers (Head Mentors if the team has none)",
    defaultInApp: true, defaultPush: true, defaultEmail: true, claimReviewers: true,
  },
  {
    id: "expenses.mine", group: "Expenses",
    label: "My expense claims",
    description: "Your expense claim is approved or denied, and when your refund is paid.",
    audience: "The person who submitted it",
    defaultInApp: true, defaultPush: true, defaultEmail: true,
  },

  // Tasks
  {
    id: "tasks.assigned", group: "Tasks",
    label: "Assigned to a task",
    description: "Someone assigns you to a task.",
    audience: "The assignee",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "tasks.due", group: "Tasks",
    label: "Due and overdue tasks",
    description: "A morning digest of your tasks due today, due tomorrow, or overdue.",
    audience: "Task assignees",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "tasks.meeting_start", group: "Tasks",
    label: "My open tasks when a meeting starts",
    description: "As each meeting you're part of starts, a list of the tasks you still have open.",
    audience: "Anyone with open tasks, at meetings for their sub-team or the whole team",
    defaultInApp: false, defaultPush: true,
  },
  {
    id: "tasks.blocked", group: "Tasks",
    label: "Blocked tasks",
    description: "A task is marked blocked.",
    audience: "Its assignees, Build Leads and Head Mentors",
    defaultInApp: true, defaultPush: false,
  },
  {
    id: "projects.status", group: "Tasks",
    label: "Projects I own",
    description: "For projects you own: someone finishes one of its tasks (a nudge to update whether it's on track, at most once a day per project), its last task is done, it's due in 7 and 2 days, or its due date passes with work still open.",
    audience: "Project owners",
    defaultInApp: true, defaultPush: true,
  },

  // Competitions
  {
    id: "competitions.countdown", group: "Competitions",
    label: "Competition countdown",
    description: "A daily countdown each morning for the 30 days before each event.",
    audience: "Everyone on the team",
    defaultInApp: false, defaultPush: true,
  },
  {
    id: "competitions.schedule", group: "Competitions",
    label: "Match schedule",
    description: "Our qualification schedule is posted at an event, or changes.",
    audience: "Everyone on the team",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "competitions.next_match", group: "Competitions",
    label: "Our next match",
    description: "Our robot is called to queue, or our match is about 20 minutes away — with our bumper color.",
    audience: "Everyone on the team",
    defaultInApp: false, defaultPush: true,
  },
  {
    id: "competitions.results", group: "Competitions",
    label: "Match results",
    description: "The score of each of our matches, with our new rank.",
    audience: "Everyone on the team",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "competitions.playoffs", group: "Competitions",
    label: "Alliance selection & playoffs",
    description: "We're picked for (or captain) a playoff alliance, win the event, or our playoff run ends.",
    audience: "Everyone on the team",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "competitions.awards", group: "Competitions",
    label: "Awards",
    description: "We win an award at an event.",
    audience: "Everyone on the team",
    defaultInApp: true, defaultPush: true,
  },

  // Tools & safety
  {
    id: "tools.due", group: "Tools & safety",
    label: "Tool returns",
    description: "A tool you checked out is due back today or is overdue.",
    audience: "The person who checked it out",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "certs.expiring", group: "Tools & safety",
    label: "Expiring certifications",
    description: "Your tool or safety certification expires within two weeks.",
    audience: "The certified member",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "safety.incident", group: "Tools & safety",
    label: "Safety incidents",
    description: "A safety incident is reported.",
    audience: "Safety Captains and Head Mentors",
    defaultInApp: true, defaultPush: true,
  },

  // Team
  {
    id: "members.approval_needed", group: "Team",
    label: "New members to approve",
    description: "Someone registers and is waiting for approval.",
    audience: "Head Mentors and Team Leadership",
    defaultInApp: true, defaultPush: true,
  },
  {
    id: "team.broadcast", group: "Team",
    label: "Announcements",
    description: "A message from a Head Mentor to the team (or to students, parents or mentors).",
    audience: "Whoever the Head Mentor sends it to",
    defaultInApp: true, defaultPush: true, required: true,
  },
  {
    id: "team.email_limit", group: "Team",
    label: "Team email limits",
    description: "Team email is close to (80%) or past its hourly or daily limit — past it, the rest are held back.",
    audience: "Head Mentors and Integration Admins",
    defaultInApp: true, defaultPush: true, required: true,
  },
  {
    id: "account", group: "Team",
    label: "My account",
    description: "Your account is approved or your roles change, and reminders to turn on two-factor.",
    audience: "You",
    defaultInApp: true, defaultPush: true, required: true,
  },

  // Platform
  {
    id: "admin.feedback", group: "Platform admin",
    label: "Feedback",
    description: "Someone sends feedback about the app (it's also emailed to you).",
    audience: "Super admins",
    defaultInApp: true, defaultPush: true, superAdminOnly: true,
  },
  {
    id: "admin.team_requests", group: "Platform admin",
    label: "New teams to approve",
    description: "Someone registers a team that isn't on FRC Manager yet and is waiting for approval.",
    audience: "Super admins",
    defaultInApp: true, defaultPush: true, superAdminOnly: true,
  },
] as const satisfies readonly TopicDef[];

export type TopicId = (typeof TOPICS)[number]["id"];

export const TOPIC_BY_ID: Record<string, TopicDef> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

export const TOPIC_GROUPS = [...new Set(TOPICS.map((t) => t.group))];
