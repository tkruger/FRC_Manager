import Link from "next/link";
import { APP_VERSION } from "@/lib/version";
import { TakeTourLink } from "@/components/tour/TakeTourLink";
import { SOURCE_URL } from "@/components/legal/LegalPage";
import { HelpBadge, type HelpTopic } from "@/components/HelpLink";

export const metadata = { title: "Help & guide — FRC Manager" };

// The in-app guide. Pages link here with a "?" icon (HelpLink) to /help#<section>.

const SECTIONS: { id: HelpTopic; title: string }[] = [
  { id: "getting-started", title: "Getting started" },
  { id: "tasks",           title: "Tasks" },
  { id: "projects",        title: "Projects" },
  { id: "templates",       title: "Task templates" },
  { id: "season",          title: "Season, robots & competitions" },
  { id: "calendar",        title: "Meeting calendar" },
  { id: "inventory",       title: "Inventory & the order queue" },
  { id: "purchasing",      title: "Orders" },
  { id: "budget",          title: "Budget" },
  { id: "expenses",        title: "Expenses & refunds" },
  { id: "tools",           title: "Tools" },
  { id: "packing",         title: "Packing for competitions" },
  { id: "safety",          title: "Safety" },
  { id: "fleet",           title: "Robot fleet" },
  { id: "volunteers",      title: "Volunteers" },
  { id: "competitions",    title: "Competitions — following along" },
  { id: "notifications",   title: "Notifications & reminders" },
  { id: "roles",           title: "Roles & permissions" },
  { id: "discord",         title: "Discord" },
  { id: "legal",           title: "Terms, privacy & source" },
];

export default function HelpPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h1 className="text-h1 text-(--color-text-primary)">Help &amp; guide</h1>
        <p className="text-body text-(--color-text-secondary) mt-1">
          How FRC Manager works, section by section. Tap the <HelpBadge /> button on a page to jump straight to its part of this guide.
          Setting up email, Discord, The Blue Alliance or push notifications? See the <Link href="/help/integrations" className="text-(--color-secondary) hover:underline">integration setup guide</Link>.
        </p>
        <p className="text-body text-(--color-text-secondary) mt-2">
          New here? <TakeTourLink /> for a quick look around, or read <Link href="/help/frc-basics" className="text-(--color-secondary) hover:underline">FRC basics</Link> if
          robotics competitions are new to you.
        </p>
      </div>

      <nav aria-label="Contents" className="card">
        <p className="text-xs font-semibold uppercase tracking-wide text-(--color-text-secondary) mb-2">Contents</p>
        <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2 list-decimal list-inside">
          {SECTIONS.map((s) => (
            <li key={s.id} className="text-sm">
              <a href={`#${s.id}`} className="text-(--color-secondary) hover:underline">{s.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <Section id="getting-started" title="Getting started">
        <H3>Head Mentors: setting up a new team</H3>
        <p>Start with the <b>season</b>: tasks, meetings, robots, inventory, orders and the budget all belong to one, so those pages stay empty until it&apos;s there. Then the time zone, your robot and competitions, inviting people and giving them roles, a task template, the budget, and your tools and parts.</p>
        <p><Link href="/getting-started" className="link">Open Getting started</Link> for the checklist, which ticks itself off as you go. It&apos;s also on Home for a new team until everything is done or you dismiss it.</p>
        <H3>Install it on your phone</H3>
        <Steps>
          <li><b>iPhone / iPad:</b> open the site in Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>. Open it from the home-screen icon — it runs full screen, like an app, and can send push notifications.</li>
          <li><b>Android:</b> open the site in Chrome, tap the <b>⋮</b> menu, then <b>Install app</b> (or <b>Add to Home screen</b>).</li>
        </Steps>
        <p>Opening FRC Manager in a phone browser shows these steps for your device (once every couple of weeks until it&apos;s installed).</p>
        <p>Want a different icon? Pick one under <b>Settings → Profile &amp; appearance → App icon</b> first, then add (or remove and re-add) the app — phones only read the icon when it&apos;s added.</p>
        <H3>Finding your way around</H3>
        <ul className="list">
          <li>On a computer, the main sections are along the top. On a phone they&apos;re in the bar at the bottom — <b>More</b> has the rest.</li>
          <li>The <b>robot picker</b> at the top filters tasks and other lists to one robot. Choose <b>All robots</b> to see everything.</li>
          <li>Your name in the top-right opens your profile, notification settings, this guide and (depending on your role) team settings.</li>
          <li>The bell shows your latest notifications.</li>
        </ul>
        <H3>Your account</H3>
        <ul className="list">
          <li><b>Confirm your email</b> from the link we send when you sign up (or <b>Settings → Profile → Send confirmation link</b>). It&apos;s needed before Google or Discord can sign in to an account that has a password.</li>
          <li>Forgot your password? Tap <b>Forgot password?</b> on the sign-in page for a reset link. Change it any time in <b>Profile → Account &amp; security</b>.</li>
          <li>To sign in with Google or Discord too, use <b>Connect</b> under <b>Sign-in methods</b> on your profile.</li>
          <li>Lost a phone or used a shared computer? <b>Sign out of all devices</b> is on your profile. Changing your password also signs out your other devices.</li>
          <li>
            <b>Two-factor authentication</b> (Profile): a code from an authenticator app on your phone when you sign in, with a password, Google or Discord. <b>Mentors and Head Mentors must turn it on within 45 days</b>, and super admins
            right away; after that, setting it up is all they can do until it&apos;s on. (Another Head Mentor can give a mentor 5 more days in Team members.) Strongly recommended for Team Leadership, Volunteer
            Coordinators and Integration Admins, who see everyone&apos;s details. <Link href="/two-factor-guide" className="link">How to set it up, step by step</Link>. Tick <b>Don&apos;t ask on this device</b> on your own phone or computer, never on a shared one. Save the backup codes: each signs you in
            once if you lose your phone. Lost both? Another Head Mentor can use <b>Reset two-factor</b> in Team members; for a team&apos;s only Head Mentor, an FRC Manager admin does it.
          </li>
          <li>After 10 wrong passwords, sign-in pauses for 15 minutes for that email.</li>
        </ul>
      </Section>

      <Section id="tasks" title="Tasks">
        <p>Everything the team needs to get done this season. Switch between three views at the top of the page:</p>
        <ul className="list">
          <li><b>Kanban</b> — cards in columns by status. Drag a card to another column to change its status — on a phone or tablet, touch and hold a card until it lifts, then drag it. <b>Future</b> holds tasks that haven&apos;t started yet — drop a card there and pick the date it should start.</li>
          <li><b>Gantt</b> — tasks on a timeline from the season start to its end (only tasks with start and due dates appear).</li>
          <li><b>List</b> — a sortable table.</li>
        </ul>
        <p><b>Present on TV</b> (top of Tasks or Gantt) shows the board and an 11-day timeline — today on the left, the next 10 days to the right — laid out for a 16:9 TV. Open it on the shop TV&apos;s browser and leave it running: it switches between the two every 20 seconds, picks up changes every minute and rolls forward each day. Move the mouse for the controls: pause, Board only, Timeline only, full screen (or press P, F and the arrow keys).</p>
        <ul className="list">
          <li><b>My tasks / All tasks</b> switches between tasks assigned to you and the whole team. Your choice is remembered.</li>
          <li><b>Scrum</b> (the switch next to it) swaps the button for a picker: your tasks, everyone's, any one person's or a sub-team's — handy for going round the room at a stand-up. It stays on for this device until you turn it off.</li>
          <li>Filter by sub-team, priority, assignee or due date (next 7, 14 or 30 days, or a custom range).</li>
          <li>Tap a task to edit it, assign people, add prerequisites or change its status.</li>
          <li>A task with prerequisites can be scheduled <b>After prerequisites</b> instead of having its own dates: say how many days it takes and how long after the last prerequisite is due it starts. Its dates are worked out — and when a prerequisite moves, it moves too, along with everything scheduled after it. Milestones just need the gap.</li>
          <li>Moving the due date of a task with fixed-date tasks after it offers to <b>move what comes after it</b> by the same number of days. Finished tasks stay put; untick the box to move just this one.</li>
          <li><b>Details</b> holds a task&apos;s notes — steps, links, checklists — and shows when the task is opened (not on cards or lists, which stay short). It&apos;s written in Markdown: use the buttons (bold, italic, heading, lists, checklist, link, code, quote) or type it (<code>**bold**</code>, <code>- [ ] to do</code>), and check it on the <b>Preview</b> tab.</li>
          <li>Marking a task <b>Blocked</b> notifies its assignees, Build Leads and Head Mentors.</li>
          <li>A task can be part of a <a href="#projects" className="link">project</a>. With no due date of its own, it&apos;s due when the project is.</li>
          <li>The progress card at the top shows how far through the build season you are and how each sub-team is doing. Tap it to collapse it.</li>
        </ul>
      </Section>

      <Section id="projects" title="Projects">
        <p>A project is a bigger piece of work with its own due date — the intake, a new drive base, the pit display — made up of tasks. A task can be in one project or none. Find them on the <b>Projects</b> tab of Tasks; a project&apos;s page shows its tasks, how much is done and how it&apos;s going.</p>
        <H3>Due dates</H3>
        <ul className="list">
          <li>Every project has a <b>due date</b>; a start date is optional.</li>
          <li>Tasks in a project don&apos;t need dates of their own: a task with no due date is <b>due when the project is</b> — in lists, filters and due-date reminders.</li>
          <li>A task can still have its own due date. If it&apos;s after the project&apos;s, you&apos;ll see a warning, but it&apos;s saved.</li>
          <li>A project can span sub-teams. Its sub-team and robot are just what new tasks in it start with.</li>
        </ul>
        <H3>On track, at risk or off track</H3>
        <ul className="list">
          <li>Each project is marked <b>On track</b>, <b>At risk</b> or <b>Off track</b>, with an optional short note (&ldquo;waiting on gearbox parts&rdquo;). A person sets it: the project&apos;s <b>owner</b>, a Head Mentor, Team Leadership or a Build Lead.</li>
          <li>The app shows a <b>suggested</b> status from how much is done compared with how much of the time has passed, any blocked tasks, and whether the due date has gone by. It&apos;s only a hint — it never changes the status on its own.</li>
          <li>When the owner or a lead finishes a task in a project, they&apos;re asked how the project is going — at most once a day per project, and always when its last task is done (with the option to mark the project done).</li>
          <li>When someone else finishes one, the owner gets a notification instead (<b>Projects I own</b> in Settings → Notifications).</li>
          <li>The owner also gets a heads-up <b>7 days</b> and <b>2 days</b> before the project is due, while it still has work open.</li>
        </ul>
        <H3>Who can do what</H3>
        <ul className="list">
          <li>Anyone who can edit tasks can start a project (they own it unless they pick someone else), add tasks to it, take them out, and quick-add tasks on its page.</li>
          <li>The owner and the leads edit it, set its status, mark it done and delete it. Deleting a project keeps its tasks unless you choose to delete them too.</li>
          <li>View-only accounts (parents) can see projects but can&apos;t change them.</li>
        </ul>
      </Section>

      <Section id="templates" title="Task templates">
        <p>
          A template is a reusable list of tasks — like your standard build-season plan — that can be added to the
          current season in one click. Head Mentors and Build Leads can create and edit templates; Head Mentors apply them.
        </p>
        <H3>When is each task due?</H3>
        <p>When adding a template task, choose <b>Task</b> or <b>Milestone</b>, then say when it&apos;s <b>due</b> — some days <b>before</b>, <b>on</b>, or <b>after</b> a date in the season:</p>
        <ul className="list">
          <li><b>Tasks</b> also say how long they <b>take</b> (days). They start that many days before they&apos;re due — e.g. “due 3 days before Week 0, takes 5 days” starts 8 days before Week 0.</li>
          <li><b>Milestones</b> are just a date — no length.</li>
          <li>The form spells it out and shows the dates it would get in your current season, e.g. “Starts Sat, Feb 7 → due Thu, Feb 12”.</li>
        </ul>
        <Table
          head={["Relative to", "Uses", "Example"]}
          rows={[
            ["Kickoff", "The season's kickoff date", "Due 3 days after kickoff"],
            ["Week 0", "The week before the Week 1 events: your Week0 event if you have one, else 7 days before Week 1 (worked out from your Week events, or the typical FRC schedule). Week 0 tasks are always added", "Due 5 days before Week 0"],
            ["Season end", "The season's end date, set in Season settings", "Due a week before the season ends"],
            ["Practice match", "Competitions designated PracticeMatch1, PracticeMatch2, …", "Due the day before each practice match"],
            ["Week competition", "Competitions designated Week0, Week1, Week2, …", "Robot packed 2 days before each event"],
            ["Playoff", "Competitions designated Playoff0, Playoff1, …", "Due on the day of each playoff"],
            ["Worlds", "The competition designated Worlds", "Due two weeks before Worlds"],
            ["Offseason competition", "Competitions designated Offseason1, Offseason2, …", "Due the day after each offseason event"],
          ]}
        />
        <H3>One competition, or every one</H3>
        <ul className="list">
          <li>Leave <b>Which one</b> blank to create the task once <b>for each</b> matching competition. Each copy is named after its event, e.g. “Pack robot — Week1”, “Pack robot — Week2”.</li>
          <li>Enter a number to target just that event — e.g. Week competition <b>1</b> means only Week1.</li>
        </ul>
        <H3>After another task</H3>
        <ul className="list">
          <li>Pick <b>Another task in this template…</b> to time a task from another one&apos;s <b>due date</b> — e.g. “Order remaining parts” due 1 day after “Design locked” is due. It moves with that task, and that task becomes a prerequisite. When the template is applied, it becomes a task scheduled <b>after its prerequisites</b>, so it keeps following them in the season.</li>
          <li>If the task it follows happens at every competition, it does too, paired by event: “Strategy debrief — Week1” follows “Event — Week1”.</li>
          <li><b>Prerequisites</b> on a template task list what has to be done first; they become real links when the template is applied.</li>
          <li>Renaming a task keeps everything that follows it pointed at it. Deleting one hands its timing to the tasks that followed it, so their dates don&apos;t change.</li>
        </ul>
        <H3>Applying a template</H3>
        <ul className="list">
          <li>On <b>Tasks → Templates</b>, a Head Mentor taps <b>Apply</b>. Tasks are added to the active season with real dates.</li>
          <li>If the season doesn&apos;t have a matching competition yet, that task is <b>skipped</b> and listed in the result. Add the competition in <Link href="/settings/season" className="link">Season settings</Link> and apply again.</li>
          <li>Applying again never duplicates tasks — only tasks that don&apos;t exist yet (for example, for a newly added competition) are created.</li>
          <li>On a template, hover a milestone or task to see everything about it, or tap <b>Clone</b> to start a new one from a copy — change what&apos;s different and save.</li>
          <li>A template task&apos;s <b>Details</b> (longer Markdown notes — steps, links, checklists) are copied to the real task when the template is applied.</li>
          <li><b>Save season as template</b> turns the current season&apos;s tasks into a new template, keeping their prerequisites.</li>
          <li>The built-in <b>Standard FRC season</b> covers kickoff prep, early design and the purchasing waves, the build up to Week 0, each competition and the season wrap-up. Use <b>▶ Present</b> on it to walk through it, or download its CSV as a starting point for your own.</li>
          <li><b>▶ Present</b> (on a template) opens full-screen slides to walk the team through it: the milestones, the whole timeline as a Gantt chart, each phase up close, who&apos;s busy when, and a checklist of what might be missing. Dates are drawn on an example season for illustration (kickoff on the second Sunday of January, Week 2 and Week 4 events, district playoffs Thursday–Saturday of Week 6, Worlds Thursday–Sunday in April, with competitions on weekends), and weekends are shaded. Long timelines scroll on their slide (↑/↓, the mouse wheel or a swipe) while the dates stay at the top. Use ←/→, space or a click to move on, <b>F</b> for full screen and <b>Esc</b> to leave. On a phone or tablet, swipe.</li>
        </ul>
        <H3>Import &amp; export (CSV)</H3>
        <ul className="list">
          <li><b>Download CSV</b> exports a template; <b>Import CSV</b> on the templates page makes a new template from one (another team&apos;s file works too), and <b>Import from CSV</b> on a template adds the file&apos;s tasks to it. Both show a preview first. The empty CSV includes an example and notes on every column.</li>
          <li>Columns <code>anchor</code> (KICKOFF, SEASON_WEEK0, SEASON_END, PRACTICE, WEEK, PLAYOFF, WORLDS, OFFSEASON, TASK) and <code>anchorNumber</code> (blank = each) set the anchor — with <code>TASK</code>, <code>anchorTaskName</code> names the task it counts from (its due date); <code>startOffset</code> is when the task <b>starts</b> (days before/after it) and <code>durationBuildDays</code> how long it takes, counting both ends, so it&apos;s due on day start + length − 1 (a 4-day task starting Thursday is due Sunday). Milestones can use a length of 0. Older CSVs without an anchor still work: positive offsets count from kickoff, negative ones back from Week 0.</li>
          <li><code>prerequisiteNames</code> lists other task names separated by <code>|</code>.</li>
        </ul>
      </Section>

      <Section id="season" title="Season, robots & competitions">
        <ul className="list">
          <li><b>Season settings</b> (Head Mentors) hold the season&apos;s start and end dates, its <b>kickoff</b> (the FRC kickoff — template tasks counted from “kickoff” use it; until it&apos;s set, the start date is used), its competitions, meeting days and times, and expected attendance. Only one season is active at a time and everything else in the app uses it. It&apos;s chosen by date: the season today falls in is active; between seasons the last one stays active until the next one starts.</li>
          <li><b>Set up the next season ahead of time</b> with <b>+ New season</b> — it&apos;s listed under <b>Upcoming seasons</b> and becomes the active season by itself on its start date. Seasons can&apos;t overlap.</li>
          <li>A meeting day can have <b>more than one meeting</b> (e.g. 3–5 pm and 6–8 pm): use <b>+ another time</b> on that day. Time fields use your device&apos;s own time picker.</li>
          <li>Changing the season&apos;s dates or meeting schedule updates every meeting that <b>hasn&apos;t started yet</b>, including ones later today — past meetings never change. Upcoming meetings move to a day&apos;s new times, days dropped from the schedule lose their meetings (unless one has a title, notes, tasks or was canceled), and new meeting days and dates get meetings. A meeting you&apos;ve moved to another time by hand keeps its time. Once the season has started, its start date is locked.</li>
          <li><b>Robots</b>: add the season&apos;s robots and use <b>Edit robot</b> to change a name, role, status, weight target or description. A robot&apos;s name always includes the season year.</li>
          <li><b>Past and upcoming seasons</b> open on their own page with their stats, robots, competitions and milestones.</li>
        </ul>
        <H3>Competitions</H3>
        <p>Add each event the team attends. Its type and number give it a designation that templates can refer to:</p>
        <Table
          head={["Type", "Designation"]}
          rows={[
            ["Practice match", "PracticeMatch1, PracticeMatch2, …"],
            ["Week competition", "Week0, Week1, Week2, …"],
            ["Playoff", "Playoff0, Playoff1, …"],
            ["Worlds", "Worlds"],
            ["Offseason competition", "Offseason1, Offseason2, …"],
          ]}
        />
        <p>Each designation can only be used once per season. Competitions also drive the daily countdown notification.</p>
        <p>
          Give each competition its <b>event code</b> (like <code>2026casnv</code>) so its <a href="#competitions" className="link">event page</a> can
          show the match schedule, results and links. Pick the event from <b>Find on The Blue Alliance</b> in the competition&apos;s dialog
          (it fills in the name, dates and location too), or paste a link to the event on The Blue Alliance, Nexus or FIRST.
        </p>
        <H3>Week numbers and Week 0</H3>
        <ul className="list">
          <li>Number each <b>Week competition</b> with its <b>official FRC week</b>: a Week 2 event is <b>2</b> and a Week 5 event is <b>5</b>, even if they&apos;re the only two you attend. Don&apos;t number them 1, 2 in the order you go.</li>
          <li><b>Week 0</b> — the build deadline — is the week before Week 1. It&apos;s your Week 0 event if you add one (number <b>0</b>); otherwise it&apos;s counted back from your lowest-numbered Week event (Week 2 on Mar 6 → Week 1 Feb 27 → Week 0 Feb 20); with no Week events, it&apos;s estimated from kickoff (about seven weeks after) and shown as “est.”.</li>
          <li>That&apos;s why the numbers matter: Week2 and Week5 entered as Week1 and Week2 would put everything counted from Week 0 — robot done, driver practice — a week early.</li>
          <li>Template tasks tied to Week 0 always get a date. Tasks for <b>each</b> week competition become one per event (“Event — Week2”, “Event — Week5”); tasks for one numbered week (e.g. Week1 only) are skipped if the season doesn&apos;t have it, and applying a template lists what was skipped.</li>
          <li>Enter each competition&apos;s <b>first day</b> as its start date — tasks count from it, and Week 0 falls on the same weekday.</li>
        </ul>
      </Section>

      <Section id="calendar" title="Meeting calendar">
        <ul className="list">
          <li>The calendar opens on the current month; use the arrows or <b>Full season</b> to look around.</li>
          <li>Meeting managers (Head Mentors, Team Leadership, Build Leads) can generate the season&apos;s meetings from the meeting days, add one-off meetings, change times, or cancel a meeting. Everyone is notified of changes to upcoming meetings.</li>
          <li><b>Subscribe</b> adds the team schedule to Google, Apple or Outlook calendar, and keeps it updated.</li>
          <li><b>Sub-team meetings</b>: when adding or editing a meeting, <b>Who&apos;s it for</b> can pick one sub-team (e.g. Programming). It shows in that sub-team&apos;s color, and its reminders and changes go to that sub-team&apos;s members plus mentors and Team Leadership — not the whole team.</li>
          <li><b>Your sub-teams</b>: pick every sub-team you&apos;re part of under <Link href="/settings/profile" className="link">Profile</Link> (Head Mentors and Team Leadership can also set them in Team members → Edit roles).</li>
          <li>As a meeting starts, everyone it&apos;s for who has open tasks gets a push listing them (<b>My open tasks when a meeting starts</b> in Settings → Notifications).</li>
        </ul>
      </Section>

      <Section id="inventory" title="Inventory & the order queue">
        <ul className="list">
          <li><b>All items</b> lists the team&apos;s stock. Taking something for a robot (<b>Acquire</b>) reduces the stock count.</li>
          <li><b>Groups and partial pieces:</b> items with the same name sit together, like tools — the full stock and its part-used pieces. On an item, <b>Add a partial piece</b> records an offcut or a part-used spool with how much is left (and can take one off the full stock if it was cut from it). Or pick the unit <b>Partial</b> when adding an item.</li>
          <li><b>Photos and labels:</b> each item can have a photo of the material, and its own code with a QR code (INV-0001…), shown on the item. Scanning the code (<b>Scan</b>) opens the item. Printing labels from the app is coming back in a better form.</li>
          <li>Each item can have a <b>minimum</b>. When stock falls to or below it, the item goes into the <b>order queue</b> automatically.</li>
          <li><b>Low stock</b> shows items at or below their minimum, with an <b>Order</b> button.</li>
          <li>The <b>Order queue</b> shows everything that needs ordering or is on its way, and where each order is. Items stay there until the delivery is received.</li>
          <li><b>Retiring an item</b> (Inventory Admins and Head Mentors): open the item and tap <b>Retire item</b>. It leaves the inventory, low stock and the order queue, and can&apos;t be added to new orders, but its history stays. Tick <b>Show retired items</b> on All items to see retired items, and open one to <b>Restore</b> it.</li>
        </ul>
        <H3>Ordering something</H3>
        <Steps>
          <li><b>Item already in inventory:</b> tap <b>Order</b>, set the quantity, priority and reason, and submit. You&apos;ll see where the order went and a link to it.</li>
          <li><b>Something new:</b> tap <b>+ Order a new item</b>. It&apos;s added to inventory with 0 in stock, put in the order queue, and the order is sent — all in one go. If an item with the same name already exists, that one is used.</li>
        </Steps>
        <p>An item that&apos;s already on an open order can&apos;t be ordered again — open the existing order from the order queue instead.</p>
      </Section>

      <Section id="purchasing" title="Orders">
        <p>
          An <b>order</b> is a group of <b>items</b> someone needs bought. One order can include parts for several sub-teams
          from several vendors. Each order has a name, an order date and a total cost.
        </p>
        <H3>Placing an order</H3>
        <Steps>
          <li>Go to <b>Orders → + New order</b>, give it a name, and pick its <b>Budget category</b> (Robot Parts — Mechanical, Tools &amp; Equipment, …). That&apos;s where its spend shows on the budget. An item that belongs somewhere else can have its own category. Each item also says <b>When it arrives</b>: <b>Not added anywhere</b> (the default — consumables, services, shirts), <b>Add to inventory</b>, or <b>Add to tools</b>. Items ordered from Inventory are set to inventory.</li>
          <li>For each item, paste the product <b>link</b> — for most FRC vendors (REV, AndyMark, WCP and other Shopify stores) the vendor, name, part number and price fill in automatically. Some sites (McMaster-Carr, Amazon) block this; just type the details.</li>
          <li>Set the quantity, sub-team, importance (Routine, Urgent or Emergency), why it&apos;s needed, and any notes for the Buyer.</li>
          <li>Paste a product link to fill in the item. If the page sells several products (a WCP parts page, or a product with sizes), you&apos;ll get a list to pick from: tick one or more and each becomes its own item. Amazon links fill in the name, price and ASIN.</li>
          <li>Not ready to submit? Tap <b>Save draft</b>. Drafts are under <b>Orders → Drafts</b> until they&apos;re submitted or deleted. Everyone on the team can see them; to work on one together, its maker picks <b>Invite a teammate</b> on the draft. People invited can edit it, add items (also from Inventory&apos;s <b>Order</b> buttons) and submit it. Only the maker can delete it. Too much for one order? <b>Split off items</b> on a draft (or a new order) lets you tick the items to move into a new draft of their own, shared with the same people; the order keeps the rest.</li>
          <li>Submit. Items show a draft ID (like DRAFT-7K2Q) until the order is approved; then each gets its permanent 4-digit item ID (0415, 0416, …). Denied or canceled orders never use up item IDs.</li>
          <li>Need to change something? Anyone who can approve or order it (and Head Mentors) can tap <b>Edit order</b> while it&apos;s open to change, add or remove items. Arrived items are locked, and every edit is noted in the order&apos;s progress.</li>
        </Steps>
        <p>You can also order straight from <b>Inventory</b> — the <b>Order</b> button on low-stock items, or <b>Order a new item</b>.</p>
        <H3>Item statuses</H3>
        <Table
          head={["Status", "Meaning"]}
          rows={[
            ["Queued", "The order is waiting for approval."],
            ["To order", "Approved and sent to the Buyer to purchase."],
            ["Ordered", "The Buyer added a tracking link or number."],
            ["Arrived", "Someone marked it arrived — and it's been added to inventory or tools, if the order said so."],
          ]}
        />
        <H3>What happens next</H3>
        <Steps>
          <li><b>Approval</b> — Order Approvers or Head Mentors approve or deny the order. Routine orders of $50 or less are approved automatically; emergencies always need approval. Approved items become <b>To order</b>.</li>
          <li><b>Buyer orders</b> — on <b>Orders → Buyer</b>, the Buyer copies or downloads the to-order items as CSV for the purchasing spreadsheet (no header; grouped by vendor; columns #XXXX item ID, Vendor, Part Name, Link, Unit Price, Qty, Order Notes, Order Date), places the orders, then selects the items that shipped together and adds one <b>tracking link or number</b> — they become <b>Ordered</b>. With the team&apos;s <Link href="/help/integrations#track123" className="link">Track123 key</Link>, the item list shows where the package is, and everyone on the order is told when it&apos;s delivered. On each order&apos;s page, under <b>Tax &amp; shipping</b>, the Buyer enters the tax and shipping charged by each vendor (the approved total is the items only).</li>
          <li><b>Arrival</b> — when a box shows up, anyone can tick the items and tap <b>Mark arrived</b>. Each becomes <b>Arrived</b> and goes where the order says: <b>inventory</b> adds it to stock (matched by its inventory link, part number or name, or created new); <b>tools</b> adds one tool per unit, each with its own TOOL-#### tag, to the tool group picked on the order (or the group with the same name, or a new group in the Other folder — sort it and set its certification on Tools); <b>not added anywhere</b> just marks it arrived.</li>
        </Steps>
        <ul className="list">
          <li><b>Export CSV</b> on an order, or on the Orders list (for every order on the tab you&apos;re viewing), downloads the items in the same spreadsheet format (no header row). In the iPhone app it opens in Safari so you can save the file.</li>
          <li>The order moves along by itself: it&apos;s ordered once every item is ordered, and complete once every item has arrived.</li>
          <li><b>Denied or canceled?</b> The person who placed the order (or its approvers, the Buyer and Head Mentors) can open it and tap <b>Fix and resubmit</b>: correct the items, then resubmit — it goes through approval again from the start, keeping its history.</li>
          <li>Captains (Team Leadership) and the Buyer can set any item&apos;s status by hand. Arrived items can&apos;t be changed back, because their stock has already been added.</li>
          <li>Each order page shows a <b>Waiting on</b> banner and a timeline of who did what and when.</li>
          <li>Whoever an order is waiting on is reminded until they act — daily for routine orders, every 3 hours for urgent and emergency ones.</li>
        </ul>
        <H3>Changing the workflow</H3>
        <p>
          <Link href="/settings/workflows" className="link">Settings → Purchase workflow</Link> shows every step. Head Mentors can
          add approval steps (for example, a mentor sign-off above $500), choose who acts and who is notified, set when a step is
          required, change reminder timing, and turn the stock and budget updates on or off. Each save is a new version; orders
          already in progress keep the version they started with.
        </p>
      </Section>

      <Section id="budget" title="Budget">
        <ul className="list">
          <li>The budget tracks three things, shown as a line chart on the Budget page and as a small chart in the first tile on the home page (everyone can see them; tap the tile to open the budget):
            <ul className="list">
              <li><b>Goal</b> — what the team plans to spend: the category allocations added up (set in <b>Edit budget</b>).</li>
              <li><b>Raised</b> — money in hand: funding marked <b>Received</b> (or the received part of <b>Partly received</b>), including what the team puts in from its own account (type <b>Team account</b>). Pledges still to come show as a dotted <b>raised + pledged</b> line, not counted as raised.</li>
              <li><b>Spent</b> — expenses, including orders placed but not yet received.</li>
            </ul>
          </li>
          <li>Head Mentors add funding with <b>+ Add funding</b> and use <b>Edit</b> on a source to mark a pledge received (with the date it came in, so it shows on the chart at the right time). The chart shows the goal, raised and spent week by week over the season.</li>
          <li>Purchases update the budget automatically: when ordered they appear as <b>Committed — on order</b>, and become a regular expense once received. Each item counts toward its order&apos;s budget category (or its own), so one order can show in several categories. A vendor&apos;s <b>tax</b> counts toward the categories of that vendor&apos;s items; its <b>shipping</b> goes to the <b>Shipping</b> category.</li>
          <li>Spend without a category shows as <b>Uncategorized</b> with links to the orders. Open one and use <b>Budget → Change</b> to fix it. That works at any stage, even after the items arrive, and moves the spend already recorded. The person who placed the order, its approvers, the Buyer, Team Leadership and Head Mentors can change it.</li>
        </ul>
      </Section>

      <Section id="expenses" title="Expenses &amp; refunds">
        <p>
          Bought something for the team? Report it on <Link href="/budget/claims" className="link">Expenses &amp; refunds</Link> (under
          <b>More</b> on a phone, or <b>Expenses &amp; refunds</b> and <b>+ Add expense</b> on the Budget page) — and ask to be paid back
          if you used your own money. Anyone on the team can, parents included.
        </p>
        <H3>Submitting an expense</H3>
        <Steps>
          <li>Tap <b>+ Add expense</b> (or <b>+ Submit an expense</b>).</li>
          <li>Check your <b>contact information</b> — the email, phone number or Discord user the Treasurer can reach you on with questions.</li>
          <li>Enter the <b>expense date</b>, the <b>amount</b> and a <b>description</b> of what it was for. Add the vendor, how you paid and the budget category if you know them (the Treasurer can pick the category).</li>
          <li>Attach the <b>receipt</b> — photos or PDFs, up to 5. Big phone photos are shrunk automatically; PDFs can be up to 4 MB. One receipt or invoice per claim is best: submit separate purchases separately.</li>
          <li>Paid with your own money? Tick <b>I paid for this myself — please pay me back</b> (a receipt is needed for a refund).</li>
          <li>Tap <b>Submit for review</b>. You&apos;ll be notified — in the app, by push and by email — when it&apos;s approved, denied, and when you&apos;re paid back.</li>
        </Steps>
        <p>Changed your mind before it&apos;s reviewed? Open it and tap <b>Withdraw</b>.</p>
        <H3>Where a claim stands</H3>
        <Table
          head={["Status", "Meaning"]}
          rows={[
            ["Waiting for review", "Submitted; a Treasurer hasn't looked at it yet."],
            ["Approved — to be paid", "A refund the Treasurer approved and recorded in the budget; you'll be paid back."],
            ["Approved — recorded", "No refund needed; it's recorded in the budget. Done."],
            ["Paid", "You've been paid back — how and when is on the claim. Done."],
            ["Denied", "Not approved; the reason is on the claim (often something to fix and submit again)."],
            ["Withdrawn", "You took it back before it was reviewed."],
          ]}
        />
        <H3>Reviewing claims (Treasurers)</H3>
        <ul className="list">
          <li>Treasurers hear about each new claim (Head Mentors do if the team has no Treasurer, and can always review). <b>Expenses &amp; refunds</b> lists <b>To review</b> and <b>To pay back</b>, with the total owed.</li>
          <li>Open a claim to see the details and receipts. <b>Approve</b> it in a budget category — that records the expense in this season&apos;s budget — or <b>Deny</b> it with the reason, which goes to the person who submitted it.</li>
          <li>Once a refund is paid, <b>Mark paid and close</b> it with how it was paid (check, Venmo, Zelle…), a reference such as the check number, and the date.</li>
          <li>Nobody approves their own claim — another Treasurer or a Head Mentor does. A Treasurer&apos;s or Head Mentor&apos;s own purchase that needs no refund (say, on the team card) is recorded straight away.</li>
          <li>Approving needs this season&apos;s budget to be set up (Budget → Edit budget).</li>
        </ul>
        <H3>Privacy and records</H3>
        <ul className="list">
          <li>Receipts are private: only the person who submitted them, Treasurers and Head Mentors can open them. Claims are visible to their submitter and the people who review them.</li>
          <li>Every change — submitted, approved, denied, paid — is in the claim&apos;s <b>History</b> and on the <b>Audit log</b> (&ldquo;Changes to expense claims&rdquo;), with who did it.</li>
        </ul>
      </Section>

      <Section id="tools" title="Tools">
        <ul className="list">
          <li>Tools are sorted like inventory: <b>folders</b> (Power tools, Hand tools, Measurement, …), then <b>sub-categories</b> (Drills &amp; drivers, Hex keys, …), then <b>tool groups</b>. A tool group is a kind of tool the team has — say, <b>Cordless drill</b> — and holds every physical one of them.</li>
          <li>Every physical tool is its own entry with its own <b>asset tag</b> (TOOL-0001, TOOL-0002, …) and barcode. A group&apos;s row shows how many there are and how many are free (&ldquo;3 tools · 2 available&rdquo;); open it to see each one.</li>
          <li>The group holds what&apos;s the same for all of them: name, folder, description, photo, <b>certification</b>, maintenance interval, cost and where to order more. A tool can have its own photo; otherwise it shows the group&apos;s.</li>
          <li><b>Add tool</b>: pick the <b>Tool group</b> to add more of a tool you already have, or <b>+ New tool group</b> for a new kind. You can add several at once; each gets its own tag. On a group&apos;s page, <b>+ Add another</b> does the same in one tap.</li>
          <li>Build Leads, Inventory Admins, Team Leadership and Head Mentors edit groups, drag them into another folder or sub-category, <b>Merge</b> two groups that are really the same tool, and manage <b>Sub-categories</b> (from the menu on Tools). Moving one tool to another group is under that tool&apos;s <b>Edit</b>.</li>
          <li>Tap a tool for its details, to check it out, or (for tool managers) to edit or retire it — it opens in a window over the list.</li>
          <li>Check a tool out with an expected return date and check it back in with its condition. The condition you report becomes that tool&apos;s condition — it doesn&apos;t affect the others in its group. Tools that are out of service or out for maintenance can&apos;t be checked out.</li>
          <li>Some tool groups need a <b>certification</b> before you can check one out — ask a Safety Captain, Inventory Admin or Head Mentor.</li>
          <li><b>Scan</b> reads a tool&apos;s QR code or asset tag to check it in or out quickly — or to move it: scan the tool, then <b>Scan where it&apos;s going</b> and scan a location (a shelf, or a toolbox drawer).</li>
          <li><b>Locations</b> are where tools live: shelves, cabinets, toolboxes, totes and cases. A toolbox or cabinet has <b>drawers</b> and a tote can have <b>sections</b>, each with its own code (LOC-0001, …) — so a tool can live in &ldquo;Red toolbox › Drawer 2&rdquo;, and its home links there. Scan a location to see what lives there (a toolbox shows each drawer), or to scan tools into it one after another; scan another drawer&apos;s code to carry on there. When you add or edit a tool, <b>Home location</b> suggests the team&apos;s locations, or type anything. Build Leads, Inventory Admins, Team Leadership and Head Mentors add, rename and delete locations (Tools → Locations).</li>
          <li><b>Packing</b> for competitions has its own tab — see <a href="#packing" className="link">Packing for competitions</a>.</li>
          <li><b>Audit log</b> (Team Leadership, Head Mentors and the Safety Captain): every tool check-out and check-in, every safety report, and every change to orders, tasks, projects, meetings and members between two dates — print it or <b>Export CSV</b> for a spreadsheet. Open it from your profile menu (top right).</li>
          <li><b>Download team data</b> (Head Mentors, in the menu under your picture): everything the team has as one zip — spreadsheets of every season&apos;s records, photos and receipts. It has members&apos; contact details and safety reports in it, so keep it somewhere private.</li>
          <li><b>History</b> — every order, task, project and meeting has a <b>History</b> list (at the bottom of the order page, task card, project page or meeting), and so does each member on Team members (name, email, phone, account status, roles, volunteer clearance, password changes — never the password): who changed what, from what to what, and when. When a member is deleted, their name and contact details are erased from the history too. Changes are kept for a year.</li>
          <li>You&apos;ll get a reminder when a tool is due back today and each day it&apos;s overdue.</li>
        </ul>
      </Section>

      <Section id="packing" title="Packing for competitions">
        <p>The <b>Packing</b> tab (under <b>More</b> on a phone) shows everything that goes to competitions: the toolboxes, totes, cases and carts that travel, what&apos;s in each, and a few loose items. Build the plan once; then for each event, start packing and check it all in.</p>
        <H3>The plan</H3>
        <ul className="list">
          <li><b>+ Toolbox</b> or <b>+ Tote</b> makes a container that travels, with as many drawers or sections as you ask for (and a top tray for a toolbox). Each drawer has its own code and QR label, so you can scan straight to it. Any location can be marked <b>Travels</b> — a shelf on Tools → Locations too.</li>
          <li><b>Drawers are homes.</b> Open a drawer and tap <b>Add to this drawer</b> to pick the tools that live there; they move there from wherever they lived (it asks first). A tool lives in one place, so a tool that lives in a traveling toolbox is packed with it and needs nothing else on the list.</li>
          <li><b>Totes are plans.</b> For a tote, case or section, add an exact tool (&ldquo;the Fluke multimeter&rdquo;) or <b>any number of a tool group</b> (&ldquo;any 2 cordless drills&rdquo; — any of the group&apos;s drills count). A tool that already lives in a traveling toolbox can&apos;t also be planned for a tote.</li>
          <li><b>Part boxes</b> are organizers of small parts — &ldquo;Button head part box&rdquo;, &ldquo;Socket head part box&rdquo; — packed as one thing. Give one a note (&ldquo;#10-32 and 1/4-20, 3/8–1 in&rdquo;) and, if you like, the inventory sub-category it usually holds (Fasteners › Bolts &amp; screws). What&apos;s in it isn&apos;t listed piece by piece. A part box can go in a drawer or a tote.</li>
          <li><b>Other items</b> (spare bumpers, a banner) are ticked off by hand. <b>Loose items</b> travel without a container — the battery cart, say.</li>
        </ul>
        <H3>Packing for an event</H3>
        <Steps>
          <li>Team Leadership or a Head Mentor taps <b>Start packing</b> and picks the competition. A banner on Home, Tools and the competition&apos;s page lets everyone join in.</li>
          <li>Go container by container: scan a toolbox, drawer or tote code to say where you&apos;re packing, then scan each tool that goes in. A tool packed somewhere other than its plan still counts, and shows where it was planned for.</li>
          <li>No barcode handy? Tick part boxes and other items, count &ldquo;any 2&rdquo; tool groups by hand, or tap <b>All here</b> on a drawer or container to pack everything planned there in one go.</li>
          <li><b>Where is it?</b> searches the plan — &ldquo;calipers&rdquo; shows Red toolbox › Drawer 2. <b>Print checklist</b> prints a paper checklist with a column for each toolbox or tote and a row for each drawer, with what&apos;s already packed ticked. The Packing tab prints a blank one.</li>
          <li>Finish packing when it&apos;s all in. Packing is a checklist only: it doesn&apos;t check tools out or change where they live.</li>
        </Steps>
        <p>Anyone on the team — parents too — can scan, tick, count and use All here, and put tools away by scanning. Build Leads, Inventory Admins, Team Leadership and Head Mentors build containers, choose what goes in each drawer and edit the pack list. Team Leadership and Head Mentors start and finish packing.</p>
      </Section>

      <Section id="safety" title="Safety">
        <ul className="list">
          <li><b>Incidents</b>: anyone can report one. Safety Captains and Head Mentors are notified straight away.</li>
          <li><b>Certifications</b>: Safety Captains, Inventory Admins and Head Mentors award and revoke them. You&apos;re reminded 14 and 3 days before yours expires.</li>
          <li><b>Inspection</b>: run FIRST&apos;s official self-inspection at <a href="https://precheck.frc.nexus/" target="_blank" rel="noopener noreferrer" className="link">PRECHECK</a>, paste the link it gives you at the end into the robot&apos;s PRECHECK box, and set its status: <b>Complete</b>, <b>Needs work</b> or <b>Incomplete</b>. The status shows on the robot&apos;s Fleet card. The in-app checklist is still there below it.</li>
        </ul>
      </Section>

      <Section id="fleet" title="Robot fleet">
        <ul className="list">
          <li>Every robot this season, with its weight against the limit (115 lb unless a target is set), weight history and open tasks.</li>
          <li>Log a weight reading from the robot&apos;s page. Head Mentors, Team Leadership and Build Leads can edit a robot&apos;s details.</li>
        </ul>
      </Section>

      <Section id="volunteers" title="Volunteers">
        <p>Every meeting needs enough adults there — two confirmed adults unless the volunteer coordinator changes it. The <Link href="/volunteers" className="link">Volunteers</Link> page shows each upcoming meeting&apos;s coverage.</p>
        <H3>Getting cleared</H3>
        <ul className="list">
          <li>Adults (Parents, Mentors, Head Mentors, Volunteer Coordinators) need a Head Mentor to mark them <b>Cleared to volunteer</b> — on <b>Settings → Team members → Volunteer clearance</b>, usually once the school&apos;s background check is done. A clearance can have an end date (e.g. when the check runs out); the coordinator sees it coming up.</li>
          <li>Add your phone number under <b>Profile</b> so the coordinator can reach you on the day — only coordinators and Head Mentors see it.</li>
        </ul>
        <H3>Signing up</H3>
        <ul className="list">
          <li>Once cleared, tap <b>Sign up</b> on any upcoming meeting (on the Volunteers page or the meeting in the calendar) — you&apos;re confirmed straight away.</li>
          <li>If the coordinator asks you to cover a meeting, you&apos;ll get a notification (and an email); <b>Confirm</b> or tap <b>Can&apos;t make it</b>. Unanswered asks get a morning nudge in the last four days.</li>
          <li>The day before each shift you get a reminder with the <b>shift instructions</b> — where to go, when, and what to do.</li>
          <li>Can&apos;t make it after all? Tap <b>Can&apos;t make it</b> under Your shifts; the coordinator hears about it if the meeting is now short.</li>
        </ul>
        <H3>Coordinating (Volunteer Coordinators and Head Mentors)</H3>
        <ul className="list">
          <li>Meetings without enough confirmed adults are marked in red on the Volunteers page and the calendar. <b>Only meetings that need adults</b> narrows the list.</li>
          <li><b>Ask someone to cover…</b> sends a cleared adult a request to confirm. The × next to a name takes them off the shift.</li>
          <li><b>Edit Shift Instructions</b> (at the top of the Volunteers page) sets how many confirmed adults a meeting needs and the default <b>shift instructions</b>. A meeting can have its own <b>special instructions</b> (a competition, an outreach event) instead.</li>
          <li>Each morning, coordinators get a list of the next two weeks&apos; meetings that are short (Head Mentors get it if the team has no coordinator).</li>
        </ul>
      </Section>

      <Section id="competitions" title="Competitions — following along">
        <p>
          <Link href="/competitions" className="link">Competitions</Link> (under <b>More</b> on a phone) lists the season&apos;s events. Each
          event&apos;s page is made for following along, especially if you&apos;re new to FRC:
        </p>
        <ul className="list">
          <li><b>Our next match</b> — its number, the time the field expects it, and our <b>bumper color</b>: red or blue tells you which side of the field to cheer for. It changes every match.</li>
          <li><b>Our matches</b> — every match we play, with partners, opponents, scores and wins or losses, and links to each on Match13 and The Blue Alliance.</li>
          <li><b>How we&apos;re doing</b> — our rank, record and, after alliance selection, our playoff alliance.</li>
          <li><b>Follow along</b> — the livestream, the Nexus queue page (when our robot is called to the field), The Blue Alliance, Match13 rankings and predictions, and FIRST&apos;s official results. The Blue Alliance app for iPhone and Android can alert you before each of our matches.</li>
          <li><b>New to FRC competitions? Start here</b> explains qualification matches, alliance selection, playoffs and queuing in plain words.</li>
        </ul>
        <p>During an event the page updates itself every minute, and the Home page shows our next match at the top. When the event has a livestream, a <b>Watch live</b> button sits at the top of the page; once match videos are uploaded, each match has a <b>▶ Video</b> link.</p>
        <H3>Team history</H3>
        <p>
          <Link href="/competitions/history" className="link">Team history</Link> (on the Competitions page) shows every season the team has
          competed: each event with our rank, record, playoff alliance and wins, and every award. Open a season for more, and an event for
          all of our matches with scores and videos.
        </p>
        <H3>Notifications during an event</H3>
        <p>Everyone on the team — parents too — gets these by default. Turn any of them off in <Link href="/settings/notifications" className="link">Settings → Notifications</Link> under <b>Competitions</b>:</p>
        <ul className="list">
          <li><b>Match schedule</b> — when our qualification schedule is posted (with our first match and bumper color), and if it changes.</li>
          <li><b>Our next match</b> — “Now queuing” when the drive team is called to the field (at events that use FRC Nexus), or about 20 minutes before the match&apos;s predicted time — with our bumper color.</li>
          <li><b>Match results</b> — the score of each match and our new rank.</li>
          <li><b>Alliance selection &amp; playoffs</b> — the alliance we&apos;re on, winning the event, or the end of our playoff run.</li>
          <li><b>Awards</b> — any award we win.</li>
        </ul>
        <p>
          <b>Not at the event?</b> Rather than turning these off, tap <b>Snooze</b> on the event&apos;s page (or in Settings → Notifications):
          for 2 hours, until tomorrow morning, or until the event ends. Snoozed alerts don&apos;t buzz your phone or email you, but still
          collect in your notifications, and they come back on by themselves.
        </p>
        <p className="text-small text-(--color-text-secondary)">Updates arrive within a few minutes of happening — in seconds if a Head Mentor or Integration Admin sets up the webhooks in Settings → Integrations → The Blue Alliance &amp; Nexus, where the team&apos;s own TBA and Nexus keys go too.</p>
        <p className="text-small text-(--color-text-secondary)">The schedule and results appear once a Head Mentor has linked the competition to its event code (see <a href="#season" className="link">Season</a>).</p>
      </Section>

      <Section id="notifications" title="Notifications & reminders">
        <p>
          Choose what you hear about in <Link href="/settings/notifications" className="link">Settings → Notifications</Link>. Each
          type can show <b>in the app</b>, as a <b>push notification</b>, or both. Volunteer shifts and coverage can also come by <b>email</b>.
        </p>
        <p>Tap the ✕ on a notification to clear it, or <b>Clear all</b> in the bell menu or on the Notifications page.</p>
        <H3>Broadcast messages</H3>
        <p>
          Head Mentors can send one message to the team from <b>Broadcast message</b> in the profile menu: pick who gets it in the
          app (with a push) — <b>Team Members</b>, <b>Parents</b> and/or <b>Mentors</b> — whether it&apos;s posted in the student and/or
          parent Discord server&apos;s announcements channel, and who also gets it by email. Tapping the notification opens the whole
          message. Every broadcast is in the Audit log.
        </p>
        <H3>Turning on push notifications</H3>
        <p>The first time you open the app on a device, it asks whether to turn on notifications. If you choose <b>Not now</b>, it won&apos;t ask again on that device — you can turn them on any time here:</p>
        <Steps>
          <li>On iPhone/iPad, first add the app to your home screen (see <a href="#getting-started" className="link">Getting started</a>) and open it from there — iOS only allows push for installed apps.</li>
          <li>Go to <b>Settings → Notifications</b> and tap <b>Turn on push</b>, then allow notifications when asked.</li>
          <li>Tap <b>Send test</b> to check it works. Repeat on each device you want notifications on.</li>
        </Steps>
        <H3>What you can get</H3>
        <ul className="list">
          <li><b>Purchasing</b> — orders waiting on you (with reminders until you act), updates on your own orders, low stock. Orders waiting on you and updates on your own orders are emailed too unless you turn email off.</li>
          <li><b>Meetings</b> — a reminder the day before and shortly before each meeting, and any changes or cancellations.</li>
          <li><b>Tasks</b> — when you&apos;re assigned, a morning digest of overdue and upcoming tasks, blocked tasks, and your open tasks as each meeting starts. For projects you own: when someone finishes one of its tasks, and a heads-up before it&apos;s due.</li>
          <li><b>Competitions</b> — a daily countdown each morning for the 30 days before every event.</li>
          <li><b>Tools &amp; safety</b> — tool returns, expiring certifications, safety incidents.</li>
          <li><b>Volunteers</b> — requests to cover a meeting, sign-up confirmations and the day-before reminder with instructions; for coordinators, meetings short of adults. These are emailed too unless you turn email off.</li>
          <li><b>Expenses</b> — for Treasurers and Head Mentors, claims to review; for everyone, when your own claim is approved, denied or paid. These are emailed too unless you turn email off.</li>
          <li><b>Team</b> — new members waiting for approval, and your own account.</li>
        </ul>
        <H3>Team email</H3>
        <p>
          Team emails — notifications, invites, welcome emails and broadcasts — are only sent once a Head Mentor connects the team&apos;s own email account in <b>Settings → Integrations → Team email</b>
          (Gmail, Outlook, Yahoo, iCloud, Zoho or any mail server) — Integration Admins can too. They then come from the
          team&apos;s address; until then, notifications still show in the app and as pushes, and invites give you links to send yourself. For <b>Gmail / Google Workspace</b>, tap <b>Connect with Google</b> and sign in with the team&apos;s account — FRC Manager only gets permission to send email, not to read the mailbox. Yahoo and iCloud need an <b>app password</b> (not the normal one). Account emails — confirming an
          address, resetting a password — always come from FRC Manager. If the team&apos;s email fails, those team emails aren&apos;t
          sent and the problem shows on the Team email page.
        </p>
        <H3>Quiet hours &amp; time zone</H3>
        <p>
          No push notifications arrive during your quiet hours (9 PM–7 AM unless you change them); reminders wait until they end.
          Emergency orders and serious safety incidents still come through. Daily digests arrive around 8 AM in your
          time zone. Meeting times use the team time zone, which Head Mentors and Team Leadership set on the same page.
        </p>
      </Section>

      <Section id="roles" title="Roles & permissions">
        <p>Head Mentors and Team Leadership approve new members and assign roles. Team Leadership can give and take away the <b>Team roles</b> — Team Member, Build Lead, Inventory Admin, Safety Captain and Team Leadership; every other role (Mentor, Parent, Treasurer, Buyer, Order Approver, Head Mentor …) is given by a Head Mentor. <b>Mentor</b> has the same access as Team Member — give a mentor Team Leadership (or other roles) for more. <b>Parents</b> are view-only: they see what a Team Member sees (except orders and robots) but can&apos;t change anything, apart from their own settings, volunteering, helping pack for competitions and scanning tools into their locations. A member can have several roles. <Link href="/settings/roles" className="link">Roles explained</Link> has the full list of who can do what.</p>
        <p><b>Inviting people:</b> Head Mentors and Team Leadership can invite people from <b>Settings → Invite people</b> — by email (separate people with commas or new lines; add names as <i>Dana Starler &lt;dana@example.com&gt;</i> or paste from an email&apos;s To: line) or with a join link the bot posts in a Discord channel. Pick the roles they&apos;ll get (Team Member by default — you can give roles up to your own; only Head Mentors can invite Head Mentors). Anyone who accepts joins the team straight away with those roles.</p>
        <Table
          head={["Role", "Can also…"]}
          rows={[
            ["Team Member", "Use tasks, tools, inventory and the calendar; start projects; place orders and mark items arrived; report incidents."],
            ["Build Lead", "Manage meetings and task templates, edit robots and tools, and edit any project and set its status."],
            ["Inventory Admin", "Manage inventory and tools, award certifications."],
            ["Order Approver", "Approve or deny orders, and edit open ones. (The budget is the Head Mentor's.)"],
            ["Safety Captain", "Award and revoke certifications; notified of safety incidents."],
            ["Buyer", "Get approved items to order, export the purchasing CSV, add tracking links or numbers and set item statuses."],
            ["Team Leadership", "Approve members and give the Team roles (Team Member, Build Lead, Inventory Admin, Safety Captain, Team Leadership), invite people, manage meetings, Discord and the team time zone; edit any project and set its status; act as captains on orders (Buyer page, item statuses); view the purchase workflow."],
            ["Mentor", "The same as Team Member — add other roles for more."],
            ["Parent", "View-only: see tasks, tools, inventory, the calendar and safety (not orders or robots), help pack for competitions and scan tools into locations. Once cleared, sign up to volunteer at meetings."],
            ["Treasurer", "Review expense claims: approve them (recording them in the budget) or deny them, and mark refunds paid."],
            ["Integration Admin", "Connect the student and parent Discord servers, and send the team's emails from its own account (Settings → Integrations, in the profile menu)."],
            ["Volunteer Coordinator", "Make sure every meeting has enough adults: ask volunteers to cover meetings, set shift instructions and adults per meeting; hears about meetings that are short."],
            ["Head Mentor", "Everything: seasons, robots, applying templates, editing the purchase workflow, acting on any purchase step, and clearing adults to volunteer. Only Head Mentors can give the roles beyond the Team roles, including Head Mentor."],
          ]}
        />
        <p>Role changes and suspensions take effect immediately.</p>
        <p><b>Deleting a member</b> (Team members → Delete) removes their access straight away and takes them off their tasks. If they have orders, safety reports, tool checkouts or certifications, those stay — shown as &ldquo;Former member&rdquo; — and the rest of their details are erased. It can&apos;t be undone.</p>
      </Section>

      <Section id="discord" title="Discord">
        <ul className="list">
          <li>Team Leadership or an <b>Integration Admin</b> connects the team&apos;s Discord servers in <b>Settings → Integrations → Discord</b>: the <b>student server</b> gets the build notifications (orders, tasks, safety, inventory); an optional <b>parent server</b> gets milestone celebrations and, in its Volunteers channel, a morning list of meetings that still need adults (and a heads-up when a volunteer drops out). Invite the same bot to both.</li>
          <li>You can sign in and sign up with <b>Continue with Discord</b> (or Google). If that account&apos;s email matches your FRC Manager account, it signs you into that account. Discord sign-in also connects you for the bot — no <code>/link</code> needed.</li>
          <li>Run <code>/link</code> in Discord to connect your account, then use commands such as <code>/tasks mine</code>, <code>/task done</code>, <code>/milestone next</code>, <code>/tool checkout</code>, <code>/stock check</code> and <code>/order request</code>. <code>/help</code> lists them all.</li>
          <li>Orders follow the same workflow and permissions in Discord as in the app.</li>
        </ul>
      </Section>

      <Section id="legal" title="Terms, privacy & source">
        <ul className="list">
          <li><Link href="/terms" className="link">Terms of Service</Link> — FRC Manager is free, open-source and run on a best-effort basis: there&apos;s no guaranteed uptime, features can change or go away, and you use it at your own risk. Please don&apos;t use it to make money.</li>
          <li><Link href="/privacy" className="link">Privacy Policy</Link> — what information the app keeps, why, and who can see it.</li>
          <li><a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="link">Source code on GitHub</a> — grab it if you&apos;d like to host FRC Manager yourself.</li>
        </ul>
      </Section>

      <p className="text-center text-small text-(--color-text-secondary)">
        FRC Manager v{APP_VERSION}
        <span className="mx-2">·</span><Link href="/terms" className="hover:text-(--color-primary)">Terms</Link>
        <span className="mx-2">·</span><Link href="/privacy" className="hover:text-(--color-primary)">Privacy</Link>
      </p>
    </div>
  );
}

// ── Building blocks ─────────────────────────────────────────────────────────

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    // scroll-mt keeps the heading clear of the fixed top bar when jumping to #id
    <section id={id} className="card scroll-mt-24 space-y-3 text-sm text-(--color-text-primary) [&_.list]:list-disc [&_.list]:pl-5 [&_.list]:space-y-1.5 [&_.link]:text-(--color-secondary) [&_.link]:underline [&_code]:rounded [&_code]:bg-(--color-surface-overlay) [&_code]:px-1 [&_code]:text-xs">
      <h2 className="text-h2 text-(--color-text-primary)">{title}</h2>
      {children}
    </section>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="text-h3 text-(--color-text-primary) pt-1">{children}</h3>;
}

function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="list-decimal pl-5 space-y-1.5">{children}</ol>;
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-(--color-border)">
      <table className="w-full text-left text-sm">
        <thead className="bg-(--color-surface-overlay)">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-(--color-border)">
          {rows.map((r) => (
            <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`px-3 py-2 align-top ${i === 0 ? "font-medium whitespace-nowrap" : "text-(--color-text-secondary)"}`}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
