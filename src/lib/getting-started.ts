// Setting up a new team: the steps for its Head Mentor (/getting-started, and the banner on Home), each
// ticked off by what the team really has. Server-only.

import { prisma } from "@/lib/prisma";

export interface SetupStep {
  id: string;
  title: string;
  /** Why it matters, in a sentence or two */
  why: string;
  /** How to do it */
  how: string;
  href: string;
  action: string;
  done: boolean;
  /** Can't be done until there's a season */
  needsSeason?: boolean;
}

export interface SetupState {
  /** In the order that works */
  steps: SetupStep[];
  /** Nice to have, whenever */
  extras: SetupStep[];
  hasSeason: boolean;
  doneCount: number;
  /** The first step still to do */
  next: SetupStep | null;
  /** The banner on Home: hidden by this person */
  hidden: boolean;
  /** A new team (or one without a season yet), so Home offers help */
  isNew: boolean;
}

const NEW_TEAM_DAYS = 90;

export async function loadSetup(teamId: string, userId: string): Promise<SetupState> {
  const inSeason = { season: { teamId } };
  const [team, me, seasons, robots, competitions, tasks, members, roles, tools, items, budgets, email, discord, tba, vendors] = await Promise.all([
    prisma.team.findUniqueOrThrow({ where: { id: teamId }, select: { timezone: true, createdAt: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { setupHiddenAt: true } }),
    // Active now or still to come: a past one alone means it's time for the next
    prisma.season.count({ where: { teamId, endDate: { gte: new Date(Date.now() - 86_400_000) } } }),
    prisma.robot.count({ where: inSeason }),
    prisma.competitionEvent.count({ where: inSeason }),
    prisma.task.count({ where: inSeason }),
    prisma.user.count({ where: { teamId, status: "ACTIVE", deletedAt: null } }),
    // Someone besides this Head Mentor has a job beyond the basic roles
    prisma.user.count({ where: { teamId, status: "ACTIVE", deletedAt: null, id: { not: userId }, roles: { some: { role: { notIn: ["TEAM_MEMBER", "PARENT", "MENTOR"] } } } } }),
    prisma.tool.count({ where: { teamId } }),
    prisma.baseInventoryItem.count({ where: inSeason }),
    prisma.budget.count({ where: inSeason }),
    prisma.teamEmailServer.count({ where: { teamId, enabled: true } }),
    prisma.discordConfig.count({ where: { teamId, active: true } }),
    prisma.teamFrcSettings.count({ where: { teamId, tbaKeyEnc: { not: null } } }),
    prisma.vendor.count({ where: { teamId } }),
  ]);
  const hasSeason = seasons > 0;

  const steps: SetupStep[] = [
    {
      id: "season", title: "Set up your season", done: hasSeason, href: "/settings/season", action: "Set up the season",
      why: "Start here. Tasks, meetings, robots, inventory, orders and the budget all belong to a season, so those pages stay empty until there is one.",
      how: "Give it a name and year, when your team starts and finishes, kickoff, and the days and times you meet. The meeting calendar is made for you.",
    },
    {
      id: "timezone", title: "Choose your team's time zone", done: !!team.timezone, href: "/settings/notifications", action: "Set the time zone",
      why: "Meeting reminders, due dates and daily summaries go by it.",
      how: "In Notification settings, under Team time zone.",
    },
    {
      id: "robot", title: "Add your robot", done: robots > 0, needsSeason: true, href: "/settings/season", action: "Add a robot",
      why: "Tasks, weight, parts lists and inspection checklists are kept per robot.",
      how: "On the Season page. A working name is fine; you can rename it after kickoff.",
    },
    {
      id: "competitions", title: "Add your competitions", done: competitions > 0, needsSeason: true, href: "/settings/season", action: "Add competitions",
      why: "They drive the countdown on Home, packing, and the due dates of competition tasks.",
      how: "On the Season page. Add the event code (like 2027casnv) to follow the schedule and results live.",
    },
    {
      id: "invite", title: "Invite your team", done: members > 1, href: "/settings/invites", action: "Invite people",
      why: "Students, mentors and parents each get their own account and see what matters to them.",
      how: "Paste a list of email addresses. Each person gets their own link, which you can copy and send yourself until the team's email is connected. Start with the other mentors and your student leaders so they can help set up.",
    },
    {
      id: "roles", title: "Give people their roles", done: roles > 0, href: "/settings/members", action: "Set roles",
      why: "Roles decide who can approve and place orders, manage tools and inventory, or run the schedule. Everyone starts as a Team Member.",
      how: "In Team members, give out jobs like Build Lead, Buyer, Order Approver, Treasurer or Safety Captain. One person can have several.",
    },
    {
      id: "tasks", title: "Fill in your build schedule", done: tasks > 0, needsSeason: true, href: "/tasks/templates", action: "Use a template",
      why: "Tasks with owners and due dates are what most of the team will open every day.",
      how: "Apply the Standard FRC season template and its dates are worked out from your kickoff and competitions. Then change what doesn't fit.",
    },
    {
      id: "budget", title: "Set your budget", done: budgets > 0, needsSeason: true, href: "/budget/setup", action: "Set up the budget",
      why: "Orders and expense claims count against it, so everyone can see what's left.",
      how: "Give each category an amount (rough is fine), then add your sponsors, grants and fundraising on the Budget page.",
    },
    {
      id: "tools", title: "Add your tools and parts", done: tools > 0 || items > 0, href: "/tools/new", action: "Add a tool",
      why: "Then students can find things, check tools out, and see what's running low.",
      how: "Start with the tools that go missing and the parts you reorder most. It's a good job for a couple of students.",
    },
  ];

  const extras: SetupStep[] = [
    {
      id: "email", title: "Connect the team's email", done: email > 0, href: "/settings/integrations", action: "Integrations",
      why: "Invites, reminders and broadcasts can then be emailed from your team's own address. Without it they only show in the app.", how: "Gmail, Google Workspace or any mail server.",
    },
    {
      id: "discord", title: "Connect Discord", done: discord > 0, href: "/settings/integrations", action: "Integrations",
      why: "Orders, milestones and announcements post to your channels, and people can check tasks and tools from Discord.", how: "Needs someone who manages the server.",
    },
    {
      id: "tba", title: "Connect The Blue Alliance", done: tba > 0, href: "/settings/integrations", action: "Integrations",
      why: "Match schedules, results and rankings during your events.", how: "Uses a free key from their site.",
    },
    {
      id: "vendors", title: "Add your vendors", done: vendors > 0, href: "/procurement/vendors", action: "Vendors",
      why: "Orders fill in the vendor for you, and the Buyer sees who to order from.", how: "One tap adds the usual FRC suppliers.",
    },
  ];

  return {
    steps, extras, hasSeason,
    doneCount: steps.filter((s) => s.done).length,
    next: steps.find((s) => !s.done) ?? null,
    hidden: !!me?.setupHiddenAt,
    isNew: !hasSeason || team.createdAt.getTime() > Date.now() - NEW_TEAM_DAYS * 86_400_000,
  };
}
