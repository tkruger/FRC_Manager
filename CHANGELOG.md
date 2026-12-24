# Changelog

## Unreleased

## 1.31.0 — 2026-12-24

- **Super admins without a team**: in Team approvals, adding a super admin whose email has no account yet offers to invite them. They get a one-time link (7 days), make an account that isn't on any team, and set up two-factor. They can approve teams, see team statistics and manage super admins, and have no team's pages or data

## 1.30.0 — 2026-12-24

- **Two-factor is now required for mentors**: Mentors and Head Mentors have 45 days to turn it on, with a daily reminder, a strip at the top of the app and a few emails. After that they can only open the page to set it up. Another Head Mentor, or a super admin, can give 5 more days (Team members, Team approvals). Super admins must set it up right away. Team Leadership, Volunteer Coordinators and Integration Admins, who can see everyone on the team, are reminded every week
- Head Mentors can reset two-factor for another Head Mentor on their team, and a reset also clears the wait after too many wrong codes
- **Two-factor guide** (`/two-factor-guide`, no sign-in needed): setting it up with Google Authenticator, step by step with pictures
- Fixed: in the home-screen app, sign-in pages taller than the screen (setting up two-factor, registering, invites) couldn't be scrolled. The two-factor key also has a Copy button now
- **Import CSV on the templates page** makes a new template from a CSV file: choose the file, check the preview, name it. Before, a CSV could only add tasks to a template you'd already made

## 1.29.0 — 2026-12-22

- **Two-factor authentication** (optional, in Profile): a code from an authenticator app when signing in, with a password, Google or Discord. Trust a device for 30 days, ten one-time backup codes, and an email when it's turned on, off or reset, or a backup code is used. Head Mentors can reset it for a member who lost their phone (Team members), and super admins for anyone (Team approvals). With it on, Download team data asks for a fresh code

## 1.28.0 — 2026-12-22

- **Getting started for new teams** (Head Mentors): a page with the steps to set up a team in the order that works — season first, then the time zone, robot, competitions, inviting people, roles, a task template, the budget, and tools and parts — each saying why it matters and how, and ticking itself off. A banner on Home shows progress and the next step for a new team until it's all done or dismissed. The "your team is approved" email and notification lead there

## 1.27.0 — 2026-12-22

- **Download team data** (Head Mentors, in the account menu): everything the team has as one zip — a spreadsheet for each kind of record across every season, all tool and inventory photos, and expense receipts. Passwords, keys and invite links are left out. Once a day per team. The same zip can be imported on the test site (tools, locations, pack list and inventory)
- **Team statistics** (super admins, from Team approvals): how many of each kind of record every team has and how much each uses the app — active people, actions over time, and teams compared per person as well as in total, for the last 7, 30 or 90 days or year, with a page for each team. Totals only, never a team's own data
  - To count people who mostly read, the app now notes which days each person opened it (only that; kept about a year). The Privacy Policy says so
- **Security**: a review of every page, export and action for anything that could cross from one team to another
  - **Discord servers belong to one team**: the bot is shared by every team, so connecting a server now takes someone who manages it on Discord (with their own Discord account connected in Profile), a server another team uses can't be connected, and a team can only post in its own servers' channels. Servers already connected keep working
  - **`/link` asks before linking**: opening the address no longer links by itself, so nobody can get their Discord account linked to yours by sending you theirs. Linking again after `/unlink` works now
  - Taking stock for a robot checks the robot is the team's
  - An account made from an emailed invite confirms its address like any other (the invite's link alone doesn't prove it)
  - Signing out stops that device's push notifications, so the next person on a shared computer doesn't get them; turn them on again after signing in
  - Updated packages with published security fixes
## 1.26.0 — 2026-12-18

- **Scrum view on Tasks**: a **Scrum** switch next to My tasks / All tasks swaps that button for a picker — mine, everyone's, any one person's or a sub-team's — on Kanban, List, Gantt and Projects, for going round the room at a stand-up. Off by default; once turned on it stays on for that device
- **Data transfer** (Head Mentors; open /settings/data-transfer — it isn't linked anywhere): download the team's tools, tool groups, locations, packing plan and inventory, photos included, as a zip, and import it on the test site. Importing only adds what that site doesn't have yet (tools by asset tag, inventory by stock tag, locations by name or code, groups by name) and never changes or deletes what's there; a tag or code that's already used there by something else gets a new one. Importing is refused on the real site. Zips from 1.25.2 (before tool groups) import too: they're sorted into tool groups and locations get a kind, the same way this update does it to the real site's data
- **Packing tab, with toolboxes, totes and part boxes**: a new **Packing** tab (after Tools; under More on phones) for getting everything to competitions
  - **Toolboxes and totes**: add a toolbox with its drawers in one go ("Red toolbox, top tray and 7 drawers"), or a tote, case or cart. Every toolbox, drawer, tote and section gets its own LOC code and QR code
  - **Fill a drawer**: tap a drawer and pick the tools that live there — that drawer becomes their home, so scanning it in the shop shows what belongs in it. **Fill a tote**: pick "any 2 cordless drills", an exact tool, or anything else
  - **Part boxes**: add "Button head part box" to a drawer or tote as one thing, with a note (#10-32 and 1/4-20) and, if you like, the inventory sub-category it usually holds — no need to list every fastener
  - **Packing for an event** is grouped by container and drawer, with progress for each and **All here** to pack a whole drawer or toolbox at once. Scan a container's code to pack into it, count tool groups by hand, and use **Where is it?** to find what's in which drawer. Loose items (battery cart, bumpers) are still there
  - **Print checklist** prints a paper checklist laid out like the toolboxes: a column for each toolbox or tote, a row for each drawer, a box to tick by everything (with how many, and the tools' tags), then the loose items with lines to write in more. From an event's packing it ticks what's already packed; from the Packing tab it's blank, for packing before an event is set up. In the app on an iPhone's home screen, which can't print a page, it opens the checklist as a PDF in Safari instead, where the share button prints it or saves it
  - Tools that live in a travelling toolbox are packed with it. Tools marked Travels to competition that aren't planned for any container are listed so nothing is forgotten
  - **Tools › Locations** shows every place as a tree (shelves, cabinets, toolboxes and their drawers) with QR codes; a tool's home links to its drawer. Tool managers (Inventory Admins, Build Leads, Team Leadership, Head Mentors) build containers and plan what goes in them; Team Leadership and Head Mentors start and finish packing; anyone can help pack. Pack list links from before still work
- **Tools in folders, like inventory**: the tools list is now folders (Power tools, Hand tools, Measurement, …) with sub-categories inside them (Drills & drivers, Hex keys, …), and each kind of tool is a **tool group** holding its tools — "Cordless drill · 3 tools · 2 available", opening to each tool with its tag, condition, home and who has it. Tool managers drag a group onto a folder or sub-category to file it (touch and hold on a phone); **Tools › Sub-categories** sets them up
  - **A tool group's page** shows its photo, details and every tool in it with its QR code, check out and check in. **+ Add another** adds one more with the next TOOL number (copying the newest one's make, model and home); **Order another** puts it on an order. Tool managers edit the group, **merge** two groups that are the same tool, and retire or restore it
  - **One set of settings per tool**: certification, maintenance interval, replacement cost and the photo belong to the group, so every drill follows the same rules (a tool can still have a photo of its own). Editing a tool changes only what it has of its own — tag, serial, make and model, condition, home — or moves it to another group
  - **Add tool** asks for the tool group first: pick one you have, or make a new one in a folder
  - **Pack lists** go by tool group, so renaming a group can't drop it off the list. **Ordered tools** join the group picked on the order, else the group with the same name, else a new group in Other
  - Existing tools were grouped by name (ignoring capitals and spacing). Where tools with the same name had different settings, the group requires a certification if any of them did, and takes the shortest maintenance interval and the most common type and cost
- **Sticky notes no longer make the background flash** when you hover over them on the task board (the lift still eases; the deeper shadow now appears at once)
- **Projects**: a new **Projects** tab under Tasks for bigger pieces of work that need to stay on the timeline. A project has a due date (and an optional start), an owner, a sub-team, a robot and details, and its own tasks. Tasks in a project don't need dates of their own — a task with none is **due on the project's due date** everywhere: the board and list ("By Jan 30"), overdue counts on Home, the morning digest, the open-task list when a meeting starts, Discord `/tasks` and `/team status`, the TV view and the Gantt (a dashed bar)
  - **On track / At risk / Off track**: each project's owner and the leads (Head Mentor, Team Leadership, Build Lead) keep its status up to date, with an optional note. The app suggests one from tasks done against time used (more than 10 points behind is At risk, 25 is Off track, past its due date with work open is Off track), but never sets it itself
  - **Asked as work gets done**: when the owner or a lead finishes a task in a project, the app asks how the project is going (at most once a day per project, and always when its last task is done). When anyone else finishes one, the owner gets a notification instead (new **Projects I own** setting, on by default). Owners also hear 7 and 2 days before it's due, and once if the due date passes with work open; assignees get a heads-up about their open tasks in it
  - **A project's page** shows its status and the suggested one, progress, details, history, and its tasks — tick them off, add one by name (due with the project), pull in existing tasks, or take them out. Tasks can also be put in a project from the task card and the New task form; Kanban cards and the List view show a task's project
  - **My projects** (the toggle beside the tabs) shows the projects you own, started or have tasks in, with a **Show all** link whenever the team has others
  - Deleting a project keeps its tasks unless you choose to delete them too. Parents and other view-only accounts can see projects but not change them, and can't be made owners
- **Overdue means the day after**: a task due today is no longer shown as overdue until tomorrow (in the team's time zone), on the board, the list and the task card
- **Discord replies never ping anyone**: a task or project name with @everyone or a role mention in it shows as text instead of notifying people
- **Renaming a tool group keeps it on the pack list**: **Rename all** on a tool now renames its pack list line too. Before, the line kept the old name, matched no tools, and could never be packed
- **Pack list progress no longer counts tools twice**: when two lines named the same tool group, every scanned tool counted toward both. The scanned tools are now shared between the lines, each tool shows under one line only, and a tool group can only be added to the list once (change how many it needs instead)
- **Past packing keeps its checklist**: a finished packing list is now checked against the pack list as it was when it finished, so adding or removing lines later doesn't change it. Removing a line that was ever packed keeps it for past packing instead of deleting it (and its ticks)
- **Locations show their QR code again**: each location on Tools → Locations has a **QR code** button with the code and a **Download SVG** for making labels
- **Discord `/task block` tells the team**: blocking a task from Discord now sends the same "Task blocked" notification to its assignees and the Build Leads and Head Mentors as blocking it in the app

## 1.25.2 — 2026-12-15

- **Data transfer export** (Head Mentors; open /settings/data-transfer — it isn't linked anywhere): download the team's tools, locations, pack list and active-season inventory, photos included, as a zip to import on the test site. Tool history, checkouts and past packing aren't included. This release only exports; importing is on the test site

## 1.25.1 — 2026-11-23

- **About page shows FRC Manager on a phone**: each feature's computer screenshot now has the same page on a phone in front of it, and a new **On your phone** section covers installing it from the home screen, push notifications, scanning tool tags with the camera, and the bottom tabs that fit each role

## 1.25.0 — 2026-11-23

- **Head Mentor check email for new teams**: when someone registers a team that's new to FRC Manager, they're emailed ("FRC Manager request for team N") asking whether they're the Head Mentor, or who is — with every super admin on CC, so replies reach them. Team approvals shows when it was last sent and has a **Send / Resend email** button on each waiting team (including ones that registered before this). Super admins can **edit the email** there — subject and text, with fill-ins for the team number and the applicant's name — send themselves a test, reset it to the original, or turn off sending it automatically

## 1.24.0 — 2026-11-17

- **Dependencies upgraded**: Next.js 16.4.6 (fixes a moderate security advisory), React 19.3, Prisma 7.10.1, and every other package to its latest release in range; plus major updates to web-push 4, dotenv 18, @hookform/resolvers 7 and ESLint 10. An older copy of zod pulled in by Vercel Blob is pinned to the app's zod, so `npm audit` reports no vulnerabilities
- **Registering a new team is clearly for the Head Mentor**: Create account says up front that a team new to FRC Manager has to be registered by its Head Mentor. Typing a team number that isn't on FRC Manager yet shows a prominent notice — registering makes you the Head Mentor, students and other mentors should ask theirs instead, and the FRC Manager admins will likely email you to confirm — with a required "I'm the Head Mentor of Team N" box (also checked on the server, for Google/Discord sign-ups too). The waiting page tells new teams to watch their email

## 1.23.0 — 2026-11-16

- **Orders → All is now a list**: every order, including the finished ones that drop off Open, in a table you can search (titles, items, vendors, part numbers, who asked), filter by status, requester and season, sort by any column, and page through (25, 50 or 100 at a time). Filters live in the address, so a filtered list can be bookmarked or shared

## 1.22.0 — 2026-11-16

- **Split an order**: on a draft or a new order, **Split off items** lets you tick items and move them into a new draft of their own (name it as you go). The order keeps the rest and is saved; the new draft is shared with the same people as the original, with the same budget category

## 1.21.0 — 2026-11-15

- **About page** (/about): a public page explaining what FRC Manager is — the main features with screenshots, everything else at a glance, and the short version of the Terms of Service (free, open source, run on a best-effort basis). Linked from the sign-in screens — a colorful "What’s FRC Manager?" card beside the sign-in card on wide screens, and a slim banner in the same colors above it on phones and tablets — and from the legal pages. The sign-in page is still where the site opens

## 1.20.1 — 2026-11-14

- **Choose where each ordered item goes when it arrives**: every item on an order has **When it arrives** — **Not added anywhere** (the default, for consumables, services, shirts…), **Add to inventory**, or **Add to tools**. Bought tools no longer end up in inventory: marking one arrived adds one tool per unit, each with its own TOOL-#### tag, its model (the part number) and price as replacement cost
- Items ordered from Inventory (low stock, the order queue, Order a new item) are set to inventory, as before; items already on orders keep going to inventory. It can be changed with Edit order until the item arrives, and the item list shows where each one goes

## 1.20.0 — 2026-11-14

- **Package tracking with Track123**: add a team Track123 key (Settings → Integrations → Package tracking) and every tracking number the Buyer adds is followed across UPS, FedEx, USPS, DHL and more. The item list shows where each package is and when it's due, and when it's delivered, the person who placed the order and everyone who worked on it are told (new **Packages delivered** notification, in the app, by push and by email) so someone unpacks it and marks it arrived
- Ordered items take a tracking **link or just the number** — the number is read from UPS, FedEx, USPS, DHL and OnTrac links, and a number on its own gets the carrier's tracking link once Track123 knows it
- The settings page shows how many packages were followed this month (the free Track123 plan has 50)

## 1.19.6 — 2026-11-12

- **Team emails only go out from the team's own email**: notifications, invites, welcome emails and broadcasts are emailed only once the team has set up its email (Settings → Integrations → Team email), and not while it's paused or failing — FRC Manager's email no longer sends them instead. Notifications still show in the app and as pushes, and invites give you the links to send yourself. Account emails (confirming an address, password resets), a new team's approval, and feedback for super admins still come from FRC Manager
- Broadcast: the email choices are turned off (with a link to set it up) until the team has its own email; Notifications settings say when nothing is emailed for that reason

## 1.19.5 — 2026-11-12

- **Delete a team request made by mistake**: on Team approvals, super admins have **Delete request** beside Approve and Deny. It removes the team and the accounts waiting on it as if they never signed up, so the team number (and those people) can register again — unlike Deny, which blocks the number
- **Cancel my request**: someone who signed up with Google or Discord and is waiting for approval can take back their request on the waiting screen (say they picked the wrong team) and choose again. A new team only they asked for goes away with it

## 1.19.4 — 2026-11-11

- The ✕ on What's new stays on Terms and Privacy when you move to them from there, and always closes the window or tab (it used to go back a page)
## 1.19.3 — 2026-11-10

- **What's new** has a floating ✕ at the top right when opened from the app (closes the window or tab, or goes back to the app on a phone)
- What's new, Terms and Privacy scroll in the home-screen app (the app keeps the window itself from scrolling, which left them stuck)
## 1.19.2 — 2026-11-10

- **What's new page**: the version number in the footer opens a public page (/changelog) of what has shipped in each 1.x release — in the browser, outside the home-screen app
## 1.19.1 — 2026-11-10

- **Fill says why it couldn't read a link**: when a store turns the app away, the message under the link now says so — asked to slow down, refused, timed out or an error — instead of a general "couldn't read that page"
- **Security fixes** (from the 2026-11-10 review):
  - Someone who has only *asked* to join a team (signed in with Google or Discord, waiting for approval) can no longer read or change that team's data — their session carries no team until they're approved, and the database refuses their changes
  - Fill and price checks have a rate limit, and only ever connect to public addresses (checked as the connection is made)
  - Uploads: a team-wide daily limit and storage cap, oversized pictures are refused, and a photo can't point at someone else's file storage
  - Links on order items and vendors must be web addresses (a bare "site.com/…" gets https:// added)
  - Every server action checks its arguments are plain values
  - Parents (view-only) can't download the orders or BOM exports — those pages were already hidden from them
  - An emailed invite that gives more than Team Member or Parent must be accepted with the invited address, and each emailed invite works exactly once
  - Scripts on every page need a per-request nonce (Content Security Policy without 'unsafe-inline')
  - The Gmail connect error and the TBA webhook verification can't be spoofed through the address bar or flooded
  - Dependencies updated: zod, undici, nodemailer 10 (no known vulnerabilities in production packages)
## 1.19.0 — 2026-11-09

- **Shared order drafts**: everyone on the team can see drafts (Orders → Drafts, split into yours and the team's). Whoever starts one can **Invite a teammate** on the draft; people invited get a notification and can edit it, add items to it (also from Inventory's Order buttons) and submit it, or leave it. Only the maker can delete it or remove people. Drafts show who's on them and who saved last
## 1.18.10 — 2026-11-09

- **Renaming an item renames its group**: when the item has a full stock and partial pieces (they share a name), saving a new name asks "Rename all N entries…?" and renames them all, so they stay together. Cancel keeps everything as it was
## 1.18.9 — 2026-11-09

- **Robot picker only when there's a choice**: Tasks, the Gantt chart and the BOM show it only when two or more robots are in Build or Competition-ready status; with one, that robot is used. On phones the picker sits on the left of the button row instead of above it
- The logo at the top left is the same size as the profile button on the right
## 1.18.8 — 2026-11-09

- **Two new app icons**: red & blue bumpers, in studio (light) and charcoal (dark)
- **The logo at the top left is a home button**: it shows a house (it always went home, but the tools icon didn't say so). On the home page itself it shows the team robot with red and blue bumpers — red along the front, blue down the side (light or dark to match the app). On phones the header also has the light/dark switch and the calendar again
## 1.18.7 — 2026-11-09

- **Tapping a photo opens a card straight away**: the small copy stands in (blurred, with "Loading photo…") while the full photo loads, and ✕ closes it at any time — before it has loaded too. If a photo can't load, the card says so
## 1.18.6 — 2026-11-08

- **WCP links fill in again**: WCP changed how its family pages (Aluminum HTD Timing Pulleys, GT2 Pulleys & Belts, …) load their parts list, so they only gave the placeholder product. All three link shapes work — /products/…, /collections/…/products/… and /products/wcp-1234. The parts list no longer fetches every part's price at once (WCP turned the app away for asking too much, which stopped even single links working); a picked part's price fills in from its own page
- **Order form's floating bar sits just above the phone tab bar** (it was a little too high), and the workflow editor's too
## 1.18.5 — 2026-11-08

- **Touch-and-hold drags lift on time on iPhones**: iOS could hold back the app's hold timer for several seconds while a finger rested on a card, so it took 4–5 seconds to pick a card up (inventory folders and the task board). The hold is now also checked every screen frame and on small finger movements. On inventory, the cards on phones are no longer links underneath — holding a link made iPhones start their own long-press and pause the page, which was the real cause there
- **Drag timing readout (for troubleshooting)**: open any page with `?debugdrag=1` and each touch-and-hold drag (inventory folders, task board) shows how long it took to lift and where the time went; `?debugdrag=0` turns it off
## 1.18.4 — 2026-11-08

- **Label printing removed for now**: the Print label / Print labels buttons on inventory, partial pieces, tools and tool locations didn't work and are gone (a better way to print labels is planned). Items, pieces, tools and locations still show their code and QR code, so labels already on things keep scanning
## 1.18.3 — 2026-11-08

- **Row buttons have borders**: Delete, Remove, Revoke, Copy link, Unpack, Add suggested, + Add condition and similar actions are now proper buttons like the page actions (destructive ones outlined in red) instead of bare text. On Members, the row reads Edit roles, Volunteer clearance, Delete — Delete last, and on phones they fit on one line
- **Order comment emails no longer repeat the comment**
## 1.18.2 — 2026-11-08

- **Home-screen icon on iOS 26**: iPhones now take the icon from the app's manifest, which lists the 180px home-screen icon first; the fallback icon iPhones look for also exists now. Adding FRC Manager to the home screen showed a plain letter "F" instead of the icon
- **The home-screen icon you choose is used right away**: after picking one in Settings → Profile & appearance, adding FRC Manager to the home screen uses it without reloading the page first (before, iPhones could still get the old icon)
- **New default app icon**: the full-color robot on orange. Notifications use it too
## 1.18.1 — 2026-11-08

- **Certification matrix on phones**: a list of each member with their certifications (and when they expire), or pick a certification to see who has it — the wide grid didn't fit. On computers the pinned Member column no longer lets the scrolling columns show through, and the page uses the standard header
## 1.18.0 — 2026-11-07

- **Ordering from inventory can go on a draft**: **Order a new item** and the low-stock **Order** button now ask where to add the item — one of your open order drafts (the latest is picked first), a new draft, or its own order submitted straight away. Drafts are finished and submitted from Orders
- **Dragging inventory on a phone no longer freezes the page**: a drag could miss the finger lifting and stay stuck, keeping the page from scrolling. The task board uses the same dragging and gets the fix too. Moving over folders is smoother as well
- **The inventory page loads faster**: closed folders are remembered by the server, so the page arrives with them closed; only the phone or the computer layout is drawn; thumbnails load as they scroll into view
- **Photos get a small copy for lists**: uploads are stored at a size that looks good on a phone or computer, plus a thumbnail the lists use, so they no longer download full photos. Tapping still opens the full photo. Existing photos get thumbnails with `npm run db:photo-thumbs`
- Notifications menu: **Clear all** and **View all** line up on phones
## 1.17.0 — 2026-11-07

- **Inventory sub-categories**: each category can have sub-categories (Gears, Belts, Pulleys, Sprockets, Chain… under Mechanical), shown as sub-folders in the inventory list. Pick one with the new **Sub-category** dropdown when adding or editing an item (it is optional), or drag an item onto a sub-folder. Inventory Admins and Head Mentors set them up under Inventory → ⋯ → **Sub-categories**; every team starts with a suggested set
- In the inventory list, a material with partial pieces is one row, closed by default — open it to see its full stock and pieces. Its name opens the item
## 1.16.0 — 2026-11-07

- **Inventory folders**: the list is sorted into a folder per category. Inventory Admins and Head Mentors drag an item onto another folder to file it (on a phone: touch and hold, then drag); its partial pieces move with it. Folders can be closed — one at a time or with **Close all folders** / **Open all folders** — and the browser remembers which ones
- **New items start in Uncategorized** instead of Mechanical, so it's clear what still needs sorting
- **Filter the inventory** by location and by item type
- **Tap a photo to see it full screen** (tap again to zoom in on that spot): item and piece photos, list thumbnails and tool photos. Photos are changed only while editing: in **Edit item** for an item, or with a piece card's **Edit** button
- Inventory on a phone: item names are shown in full across the card; **Use on Robot** is on the item's page (top right)

## 1.15.0 — 2026-11-07

- **Partial pieces are managed on their item**: the full-stock item has a **Partial pieces** section you scroll through — one card per piece with its own photo (tap to add or change), its own label code and QR, how much is left and where it is (edit in place), and **Label**, **Use on Robot** and **Used up**. Adding several pieces gives each its own code. In the inventory list, a piece opens its item at that piece; a piece's own page links back to all pieces
- **Photos are stored in the app** (like expense receipts) — tool and inventory photos no longer need Vercel Blob, so uploading works everywhere; they're only shown to the team. Older Blob photos keep working

**Inventory**
- **Grouped like tools**: items with the same name sit together under one heading with the total on hand — the full stock and its partial pieces. On a phone, Inventory is a list of cards instead of a table
- **Partial pieces**: a new unit, **Partial**, for part-used material (an offcut, a part-used spool), with **Amount left** ("about 18 in", "half a sheet"). **Add a partial piece** on an item copies its details, takes a photo of the piece, and can take one off the full stock. Deliveries never add to a partial piece
- **Photos**: upload or take a photo of the material on its page; it shows in the list
- **QR labels**: every item gets a label code (INV-0001…, existing items included). **Print label** on an item, **Print labels** for the whole inventory; scanning a label on the Scan page opens the item
- Fixed: a card's own spacing and accent borders were being ignored (e.g. the order's item list and "Waiting on" banner now look as intended)

## 1.14.1 — 2026-11-07

- The **Robot** picker on Tasks and the Gantt chart is one solid drop-down (it showed a black box inside a see-through frame)

- **Page buttons, the same everywhere**: every page header has its title and Guide on the left and its actions on the right — at most two framed buttons and the main (filled) one on a computer, with the rest in a **⋯ More** menu. On a phone it's just the main button and ⋯ (or a page's single button), so nothing wraps. Destructive actions (Cancel order) are last in the menu, in red. On an order: Approve is the main button while it's waiting on you, Change status once it's approved; Export CSV, Check prices and Cancel order are under ⋯
- The Guide button sits right after the page title on a computer (even when the title wraps) and at the right of the title row on a phone; page buttons line up with the title (the breadcrumb sits above), are right-aligned on a phone, and the ⋯ menu is solid

## 1.14.0 — 2026-11-06

- **Split vendor orders**: when some items are out of stock, the Buyer can split a vendor's items over more than one order (**+ Split … items onto another order** under Vendor orders) — each with its own vendor order number, tax and shipping, and the items picked for it. Tax counts toward that order's items; the order's history records each one

- **Vendor order number**: the order's **Vendor orders** card (was Tax & shipping) takes each vendor's own order number alongside its tax and shipping — handy when following up with the vendor after ordering. It's in the order's history
- **Comments on orders**: anyone working on an order can post a comment — a back order, a broken link, a vendor that can't fill it. Everyone on the order (who placed it, approved it, is buying it or commented) is told in the app, by push and by email (**Comments on orders I'm part of**). Authors, the Buyer and captains can remove a comment

- **Check prices** (Buyers and captains, on an order): looks up every item still to order on its store again and shows what changed — old → new, and the difference for those items. **Update prices** saves them, records them in the order's history and tells everyone on the order. Items whose store can't be read are listed to check by hand

- After **Import CSV**, every line with a link is filled in from it (only the blanks — the file's own values stay)
- **Mouser** links fill in: the manufacturer and part number from the link itself, and — with a free Mouser Search API key in **Settings → Integrations → Mouser** — the description, Mouser's part number and the price

- **Import CSV** on New order: fill the order's items from a spreadsheet — an order's own **Export CSV**, or any file with a header row (Item, Vendor, Link, Price, Qty, Notes, Part number, Sub-team, Importance, Why). Check them, then submit
- New order has a red **Cancel** next to Save draft and Submit order (it asks first if you've started filling it in)

- Buttons are never just a bare word: **Cancel order**, deletes and removes are solid red, and Cancel / Edit / Rename buttons have a frame
- Sub-team names on the season progress card, the task list and a task's card sit on their sticky-note color (dark text on a light tint), so dark colors like Electrical are easy to read

- **Share links**: a share button on orders, tasks, expense claims, competitions, meetings (Calendar), volunteer shifts and the Calendar itself. On a phone it opens the phone's share sheet (Messages, WhatsApp, Mail…); on a computer it copies the link. Whoever opens it signs in if they need to and lands right on it. On Android (and Chrome on a computer) the link opens in the installed app; on iPhone it opens in Safari

**Editing orders**
- **Edit order** saves exactly what changed in the order's history, item by item ("9001 Bearings: vendor "AndyMark" → "REV"; 9002 Bolts: quantity 10 → 12"), and tells everyone on the order — whoever placed it and everyone who has worked on it — in the app, by push and by email (**Changes to orders I'm part of** in Settings → Notifications)
- Items already **Ordered** or **Arrived** keep their price and quantity and can't be removed; everything else about them (name, vendor, link, notes…) can still be fixed. A Buyer can set an item back to To order to change it — that's in the history too
- Received orders can still be edited (names, vendors, links, notes) — no new items
- **Change status** sits next to **Edit order** (with **Export CSV**) at the top of the order. It opens one card: pick the new status, tick the items ("Your change will apply to 3 items"), **Apply status** — or **Cancel**. Checkboxes only show while changing status. Choosing **Ordered** offers the tracking link right there. The Buyer page works the same way

## 1.13.3 — 2026-11-05

- iPhone home-screen app: the bottom bar no longer gets stuck partway up the screen after typing or picking from a drop-down (e.g. on Settings → Notifications)

- **Order emails**: orders waiting on you (to approve, order or receive) and updates on your own orders (approved, denied, ordered, delivered, canceled) are now emailed as well as pushed — on by default, and each person can turn email off in Settings → Notifications. Expense claim reviews and updates already email by default. Sent from the team's email when it's set up

## 1.13.2 — 2026-11-05

- **Snooze competition alerts** is easier to spot: proper buttons in a card, plus **Snooze for 1–30 days** (ends at 7 AM that morning). While snoozed, a highlighted banner shows until when, with **Turn back on**

- Home's **Overdue tasks** tile now counts only **your** overdue tasks (a parent: their students'). To see the whole team's, turn on **Show the whole team's overdue tasks** in Profile → Home screen

## 1.13.1 — 2026-11-05

- Budget setup: a category set to **$0 stays $0** (it used to jump back to the suggested amount), and each category has a **Not used** box — for anything the team doesn't spend on, like pneumatics. Not-used categories are $0, hidden on the Budget page, and left out of the category choices on orders and expense claims

## 1.13.0 — 2026-11-05

- **Budget changes in the audit log**: category allocations, funding sources (added, edited — e.g. a pledge marked received — and removed) and expenses logged on the budget now record who changed what, from → to. Find them under **Changes to the budget, funding and expenses** on the Audit log, or **History** at the bottom of the Budget page (Treasurers and Head Mentors). Spending that orders record on their own stays in each order's history
**Real names & parents**
- Sign-up (email, Google/Discord and invites) and Profile now ask for a **first and last name** — a single word or a username isn't accepted, and Profile asks anyone whose name is only one word to add the rest
- **Whose parent are you?** Signing up, a parent can tick **I'm a parent or guardian of a student on the team** and name their students. Mentors see it on the approval list, and **Approve** starts with the Parent role picked
- Parents and students are **linked**: names that match a student on the team link automatically (also when the student joins later; a first name alone works when the last name matches the parent's). Parents can add or remove their students under **My students** in Profile, and Team members shows "Parent of …" and "Parents: …"

## 1.12.1 — 2026-11-05

- Sign-in, sign-up and invite pages warn that Discord is often blocked on school Wi-Fi (sign-in then fails); a failed sign-in mentions it too
- **Invites with names**: invite by email now also takes `Dana Starler <dana@example.com>` (or `"Starler, Dana" <…>`), so you can paste straight from an email’s To: line. The name greets them in the invite email, fills in their sign-up form, and shows in Open invites. Plain addresses work as before; anything that isn’t an address is listed back as skipped

## 1.12.0 — 2026-11-05

- iPhone home-screen app: fixed the bottom bar being pushed partly off the bottom of the screen

**App tour & FRC basics**
- **App tour**: the first time someone opens Home, a short tour points out each part of the screen — the bottom bar (or the top tabs on a computer), More, the bell and the profile menu — and what they can do there. It's different for **parents, students, mentors and Head Mentors**, can be skipped, and doesn't come back once finished (on any device). **Take the tour** in the profile menu or on Help runs it again
- The tour has a picture for each step, cards that slide in, a progress bar, and a highlight with a bright double border and a pulsing ring so it stands out in dark mode too (motion is turned off for anyone who has reduced motion set)
- The tour and the first-visit questions (turn on notifications, add to the home screen) never overlap. Taking the tour, they're part of it — a **Turn on notifications** step and an **Add it to your home screen** step near the end, when they apply — and aren't asked again afterward. Choosing **Not now** on the tour (or skipping it early) leaves them to come up on their own, one at a time
- The tour explains **volunteering**: parents get how to get cleared, sign up, answer a request, get shift reminders and drop out; **Volunteer Coordinators and Head Mentors** get how coverage works, asking someone to cover, and setting shift instructions — each with a small drawn preview of the screen, the button that matters highlighted
- **New to FRC?** The tour can start with four quick cards on how FRC works — what it is, the season, a competition, and the words you'll hear — and there's a full **FRC basics** page (Help → FRC basics): the season month by month, how matches and events work, how a team works, a glossary, and how families help

## 1.11.0 — 2026-11-04

**Team email**
- **Google Workspace — service account**: a new way to send the team's email for teams with a Workspace — upload the service account's key file (JSON, or base64), name the one mailbox it sends as, and **Check and save** confirms it with Google before storing the key encrypted. Nothing goes in the site's Vercel settings; FRC Manager only ever sends as that mailbox
- **Sending limits** on every team's email, whichever way it goes out (250 an hour and 1,000 a day unless changed on the Team email page): Head Mentors and Integration Admins get a heads-up at 80% of either limit, and past either, no more are sent until it resets (and they're told). A guard against the app ever being used to send spam
- The integration setup guide covers the service account (Google Cloud, Admin console domain-wide delegation) and the limits

## 1.10.1 — 2026-11-03

- **Integration setup guide** (Help → integration setup guide, and linked from Settings → Integrations, Team email, Discord and The Blue Alliance & Nexus): step-by-step setup for site settings, background jobs, Gmail / Google Workspace (Google Cloud, scopes, redirect address, verification), other mail providers, Discord, The Blue Alliance, FRC Nexus, push notifications and storage — with this site's own addresses filled in — plus **how your data is protected**

## 1.10.0 — 2026-11-03

- **Team email with Gmail** now connects with Google (the Gmail API) instead of an app password: tap **Connect with Google** in Settings → Integrations → Team email and sign in with the team's Google or Workspace account. FRC Manager only gets permission to send (not read) email, the connection is stored encrypted, and removing it revokes the access. The From name and a Send-mail-as alias can be set after connecting

## 1.9.1.1 — 2026-11-02

**Housekeeping (storage)**
- Tool photos are shrunk on the phone before uploading (longest side 1600px) — a few hundred KB instead of several MB
- Replaced tool photos are deleted, and a daily sweep removes uploaded photos no tool uses (e.g. a form closed after picking one)
- Old rows are cleared out: read notifications after 90 days (any after 180), reminder bookkeeping after 180 days, Discord command logs after 90 days
- The `dev` branch no longer makes its own Vercel deployment (it was identical to preprod), halving the deployments stored

## 1.9.1 — 2026-11-02

**Broadcast messages**
- Head Mentors: **Broadcast message** in the profile menu sends one message to **Team Members**, **Parents** and/or **Mentors** — in the app with a push notification (tapping it opens the whole message in a card), posted in the student and/or parent Discord server's announcements channel, and by email to the groups you pick. It shows how many people each choice reaches, asks before sending, and lists recent broadcasts
- Discord settings: an **Announcements channel** for each server (broadcasts use the general channel until it's set)
- Broadcasts are in the **Audit log** — what was sent, and to whom
- **Invite people** left the profile menu — it's on the Team members page

## 1.9.0.7 — 2026-11-01

- Volunteer settings (adults each meeting needs, default shift instructions) moved to their own page — **Edit Shift Instructions** at the top of the Volunteers page, for volunteer coordinators and Head Mentors

## 1.9.0.6 — 2026-11-01

- **Snooze competition alerts** — for when you're not at the event: on the event's page or in Settings → Notifications, pause schedule, next-match, result and award alerts for **2 hours**, **until tomorrow morning** or **until the event ends**. No push or email while snoozed; they still collect in your notifications and come back on by themselves

## 1.9.0.5 — 2026-11-01

- Super admins can **Edit roles** on their own row in Team members (Head Mentor stays on — nobody can remove it from a super admin). Everyone else still can't change their own roles

## 1.9.0.4 — 2026-11-01

- Volunteer clearance is for adults only: students no longer get a **Volunteer clearance** control on Team members, a Volunteering section on their profile, or a place on the Volunteers page, and a student can't be cleared, sign up or be asked to cover a meeting (an old clearance can still be removed)

## 1.9.0.3 — 2026-11-01

- The Blue Alliance webhook: the verification code now always shows up, even if a secret from the earlier setup is still saved; **Check for code** refreshes it without reloading the page

## 1.9.0.2 — 2026-11-01

- The Blue Alliance webhook setup now follows how myTBA works: add the URL in myTBA, the **verification code** TBA sends shows up on the settings page (even before anything else is saved) to enter back in myTBA, then paste the **secret myTBA made** into **Webhook secret**. Updates are accepted once the secret is saved

- Phones: the **bottom bar** puts first what matters to you, like Home does — parents get **Volunteers, Calendar, Events, Season**; students **Tasks, Calendar, Events, Tools**; mentors **Tasks, Orders, Budget, Calendar**. Everything else is under **More**

- iPhone home-screen app: the bottom tab bar no longer floats up the screen while scrolling — in the home-screen app the page now scrolls inside the app instead of moving the whole window, which is what iOS got wrong. Each page opens at the top

- **Home**: when you've been asked to volunteer at a meeting, the request is the first thing on the page — the meeting, its date and time and who asked — with **Confirm** and **Can't make it** right there, the shift instructions, **Details** to open it on the Volunteers page, and a count of any other requests waiting

## 1.9.0.1 — 2026-11-01

- New **Slice** color scheme — orange and teal — and it's now the default. Anyone who already picked a scheme keeps it; **FRC Classic** (red and blue) is still in Profile → Color theme

## 1.9.0 — 2026-11-01

**Competitions**
- **Competitions** page (**Events** in the menu; under **More** on phones), and an event page for each competition: **our next match** with its expected time and our **bumper color** (red or blue — who to cheer for), partners and opponents; **our matches** with scores and wins/losses; our **rank and record** and playoff alliance. It updates itself every minute during the event
- **Follow along** links on each event: the livestream, the Nexus queue page, The Blue Alliance, Match13 rankings and predictions, FIRST's official results, and The Blue Alliance app — plus a plain-language **New to FRC competitions?** explainer for parents
- During a competition (and the week before), the Home page shows it at the top with our next match
- Season settings: each competition takes its **event code** — pick it from **Find on The Blue Alliance** (fills in the name, dates, location and Week number) or paste a TBA, Nexus or FIRST link
- New guide section: **Competitions — following along**
- **Live competition notifications**, on for everyone (parents too) and each one can be turned off in Settings → Notifications: **Match schedule** (posted or changed, with our first match and bumper color), **Our next match** (“Now queuing” at events that use FRC Nexus, otherwise about 20 minutes before the predicted time, with our bumper color), **Match results** (score and our new rank), **Alliance selection & playoffs** (our alliance, winning the event, or the end of our run) and **Awards**
- Updates are checked every 5 minutes during a linked competition; optional The Blue Alliance and Nexus webhooks make them near-instant
- **Each team uses its own keys**: Settings → Integrations → **The Blue Alliance & Nexus** (Head Mentors and Integration Admins) takes the team's TBA Read API key and Nexus API key, and gives the team its own private webhook addresses (with a generated TBA secret and the verification code TBA sends back). Until a team adds a TBA key, the app's shared key is used if there is one
- The daily competition countdown opens the competition's page
- **Watch live** button on an event's page when it has a livestream (YouTube or Twitch), and a **▶ Video** link on each match once its video is up; awards won show at the top
- **Team history** (Competitions → Team history): every season the team has competed, with each event's rank, record, alliance and wins, and every award — plus a page for each season and each past event with all of our matches, scores and videos

**Menus**
- The profile menu is shorter: **Discord** and **Team email** are now one **Integrations** page, which shows where each stands (and whether The Blue Alliance is connected)
- **Expenses & refunds** left the profile menu — it stays under **More** on phones and on the Budget page
- **Season settings** left the profile menu too — it is the same page as **Season** in the main menu
- Team members: active members are split into **Students** (the Team Member role) and **Adults**
- **Home** puts first what matters most to each person: parents see Volunteers, Calendar, Competitions and Season first; students Tasks, Calendar and Competitions; mentors Tasks, Orders and Budget. Adults get a **Volunteers** tile and a stat with their next shift or how many meetings in the next two weeks still need adults

**Meetings & sub-teams**
- Members can be in **any number of sub-teams** — pick yours on your Profile (Head Mentors and Team Leadership can set anyone's in Team members → Edit roles); they show on the Team members list
- **Sub-team meetings**: a meeting can be just for one sub-team (**Who's it for** when adding or editing it). It shows in the sub-team's color on the calendar, and its reminders and changes go to that sub-team plus mentors and Team Leadership
- **Your open tasks when a meeting starts**: a push to everyone the meeting is for who has open tasks, listing them (due dates and blocked ones marked). On by default; turn it off in Settings → Notifications

**Feedback**
- **Give feedback** from anywhere (the footer of every page and the profile menu): an idea, a problem or anything else goes to the app's super admins by email and as a notification — with who sent it, their team and the page they were on. Replying to the email answers the sender

**Fixes**
- iPhone home-screen app: the bottom tab bar could float partway up the screen while scrolling a long page (not just after typing) — it now stays at the bottom
- Phones: the end of each page no longer hides behind the bottom tab bar

**Roles**
- Team Leadership can give and take away only the **Team roles** — Team Member, Build Lead, Inventory Admin, Safety Captain and Team Leadership. Every other role (Mentor, Parent, Treasurer, Buyer, Order Approver, Volunteer Coordinator, Integration Admin, Head Mentor) is given by a Head Mentor; the role pickers mark them “Head Mentor only”
- Task templates are managed by Head Mentors and Build Leads (no longer Inventory Admins)

## 1.8.4.1 — 2026-11-01

- Role names in title case like the rest: **Order Approver**, **Volunteer Coordinator** and **Integration Admin** (also in saved purchase workflows and order history)
- The guide has its own **Expenses & refunds** section: submitting an expense step by step, what each status means, how Treasurers review and pay back, and who can see receipts. The Guide button on the expense pages opens it

## 1.8.4 — 2026-11-01

**Expenses & refunds**
- **Expenses & refunds**: anyone on the team (parents too) can submit an expense with **+ Add expense** — contact information, date, amount, description, vendor, how it was paid, budget category and receipts (photos or PDFs, kept private) — and tick **I paid for this myself — please pay me back** to ask for a refund
- **Treasurer** role (new): gets notified (in the app, push and email) and works a queue — **To review** (approve, which records it in the budget, or deny with a reason) and **To pay back** (mark a refund paid with how, a reference and the date, which closes it). The submitter is notified at each step; nobody approves their own claim; a Treasurer's or Head Mentor's own purchase with no refund is recorded right away. Head Mentors can review too
- Every change to an expense claim is in its History and on the Audit log (“Changes to expense claims”)
- Budget page: “Log expense” is now **+ Add expense** for everyone, plus **Expenses & refunds** (also in the profile menu, and **Expenses** in the bottom bar's More menu on phones)

## 1.8.3 — 2026-10-31

**Budget**
- Budget chart: a dotted **raised + pledged** line above the raised line shows money promised but not in yet (from the day each pledge was entered). The expanded chart lists what's pledged, and the home page tile shows “$X raised + $Y pledged”

## 1.8.2 — 2026-10-31

**Integrations**
- **Integration admin** role: sets up the team's integrations — its Discord servers and its own email — without needing to be a Head Mentor or Team Leadership
- **Parent Discord server**: alongside the student server (which keeps every build notification), a team can connect a parent server. It gets milestone celebrations and a Volunteers channel: a morning list of the next two weeks' meetings that still need adults, and a post when a volunteer drops out of a meeting that's now short. Slash commands work in both; Discord join links can be posted in either. Existing Discord connections become the student server

**Terms & sign-up**
- **Terms of Service** updated: no guaranteed uptime, features may change or go away, use at your own risk and discretion; how to grab the source from GitHub and host it yourself; and a request not to use it to make money. Every page now has a footer with Terms, Privacy, the source code and the version, and the guide ends with a “Terms, privacy & source” section
- Signing up (email, Google/Discord, or from an invite) needs a tick in “I agree to the Terms of Service and Privacy Policy”; when each member agreed is recorded

## 1.8.0 — 2026-10-31

**Tasks**
- **Present on TV** (Tasks and Gantt): a full-screen view laid out for a 16:9 1080p TV that cycles between the task board (what's due, started or happening in the next 11 days, plus the last week's finished work) and an 11-day timeline — today on the left, the next 10 days to the right, competitions marked. It refreshes every minute and rolls forward with the days. Pause, Board only, Timeline only and full screen in the controls (or P, F, arrow keys)
- Task board: sticky notes are colored by **sub-team** (Mechanical red, Electrical blue, …) instead of random colors, and that's now the default look. Plain cards are outlined in their sub-team's color. Anyone who picked plain cards or one note color keeps it (Settings → Profile & appearance → Task board)

**Volunteers**
- Adults who aren't cleared yet (or whose clearance ended) are told to talk to a Head Mentor about getting cleared — naming the team's Head Mentors on the Volunteers page, where each meeting shows “Cleared adults only” instead of Sign up — and the same note appears on the meeting in the calendar, the view-only banner and their profile

**Fixes**
- iPhone: after the keyboard closes, the bottom tab bar (and the background) go back to the bottom of the screen. iOS sometimes left the screen a keyboard short, drawing them two-thirds of the way down until the app was reloaded

## 1.7.2 — 2026-10-31

**Orders**
- **Fix and resubmit**: a denied or canceled order can be corrected and sent for approval again from its page — by the person who placed it, its approvers, the Buyer or Head Mentors. It keeps its history and goes through the workflow from the start; restocks it was for are picked back up from the order queue
- Denying or canceling an order takes its committed spend off the budget (it used to stay)

**Fixes**
- iPhone: the bottom tab bar no longer floats up the screen while scrolling long pages (it's solid now, like the top bar — the see-through blur is what iOS drew in the wrong place)

## 1.7.1 — 2026-10-30

- The robot picker is gone from the top bar. Tasks and the Gantt chart have a **Robot** filter beside their buttons instead (the BOM already had its own), and it only appears when the season has more than one robot — with one robot nothing is filtered

## 1.7.0 — 2026-10-30

**Volunteers**
- Every meeting needs enough adults — two confirmed adults by default. The new **Volunteers** page shows each upcoming meeting's coverage, and meetings that are short are flagged there and (for coordinators) on the calendar
- **Parent** role: sees what a Team Member sees, but view-only (enforced for every change, not just hidden buttons); a banner says so. Parents can still help pack for competitions and scan tools into their locations, and don't see Orders, Fleet or the robot picker
- **Volunteer coordinator** role: asks cleared adults to cover meetings, takes people off shifts, sets the default shift instructions and how many adults a meeting needs, gives a meeting its own special instructions, and gets a morning list of the next two weeks' gaps
- Head Mentors mark adults **Cleared to volunteer** (optionally until a date) on Team members. Only cleared adults can sign up; ones asked by the coordinator confirm or decline
- Reminders: the day before each shift (with the instructions), morning nudges for unanswered asks, and a heads-up to coordinators when someone drops out of a meeting that's now short
- Volunteer notifications can also come by **email** (on by default; each person can turn it off in Settings → Notifications)
- Phone number on your profile (optional), shown only to coordinators and Head Mentors
- Regenerating the meeting schedule keeps meetings that adults have signed up for

**Orders & budget**
- **Order approver** replaces the Treasurer role (existing Treasurers become Order approvers). It approves, denies and edits open orders only; setting up the budget, logging expenses and recording funding are now for Head Mentors, and vendors for Head Mentors and Inventory Admins
- **Tax & shipping per vendor**: once an order is approved, the Buyer enters each vendor's tax and shipping on the order's page. Tax counts as spend in the categories of that vendor's items; shipping goes to a new **Shipping** budget category. The order's total cost includes them, and spend already in the budget is updated when they change
- New or edited order: Enter no longer submits the order — it moves to the next item's Link box (adding an item after the last one), so you can paste link after link

**Change history & audit log**
- **Change history** for orders (including their items and tax & shipping), tasks, meetings and members: who changed which field, from what to what, and when. Open **History** on an order, task card, meeting or member. Changes made from Discord count as the linked member's; background jobs show as System. Kept for a year
- Member history covers name, email, phone, account status, roles, volunteer clearance and password changes (never the password); deleting a member erases their name and contact details from it
- **Audit log**: one place to find it — your profile menu — with changes alongside tool check-outs and safety reports, and **Export CSV** for the dates and filter you're viewing

**Team & notifications**
- **Team email**: Head Mentors can connect the team's own email account (Gmail, Outlook, Yahoo, iCloud, Zoho or any mail server) in Settings → Team email. Notifications, invites and welcome emails then come from the team; account emails still come from FRC Manager, which also sends anything the team's server fails to. The password is stored encrypted
- **Clear notifications**: ✕ on each one, or Clear all, in the bell menu and on the Notifications page. Marking all as read from the bell now works
- Roles explained and the guide list the new roles; the guide's Mentor row now matches what Mentors can do (Team Member access)
- The test site (frc-manager.vercel.app) is marked: an amber hazard stripe along the top, a TEST tag beside the logo, and “TEST ·” in the tab title

**Seasons & forms**
- Date ranges: picking a start date fills an empty end (or due) date with the same day — seasons, competitions, tasks, the Kanban custom range and the audit log filter
- Adding a Week competition explains to use the official FRC week number and why it matters for Week 0; the guide has a new “Week numbers and Week 0” section
- Meetings can be linked directly (`/calendar?meeting=…`)

**Fixes**
- First visit on a phone: the “turn on notifications” question and the “add to home screen” steps take turns instead of opening on top of each other
- iPhone: the bottom tab bar (and top bar) stay put while scrolling long pages
- Team members on phones: names no longer get squeezed into a one-letter column
- The meeting card shows its date correctly in every time zone

## 1.6.0 — 2026-10-24

**Seasons**
- Seasons have a **Kickoff** date separate from the season's start. Template tasks counted from kickoff (and the Week 1 estimate) use it; until it's set, the start date is used as before. The kickoff shows on the season card, the Gantt's kickoff line, the calendar and the calendar feed's KICKOFF event
- Home page countdown follows the season in order: the next season's start, kickoff, Week 0, each competition (“Now” while one is on), then the season's end

**Budget**
- The unused “Total estimated revenue” field is gone from Edit budget — money raised and pledged comes from the funding sources

**Fixes**
- Dates no longer show a day early in some time zones (e.g. the Tasks progress card and the Templates page)

## 1.5.0 — 2026-10-23

**Budget**
- Track the **goal** (planned spend), how much has been **raised** (received funding, including a new **Team account** type for the team's own contribution; pledges shown separately) and how much has been **spent**
- The Budget page shows goal, raised and spent as a line chart over the season, and the badge warns when spending runs ahead of what's been raised
- Funding sources can be edited (e.g. mark a pledge received, with the date) or removed, and partly received pledges record how much has come in
- Home page: the first tile is the budget — a small goal / raised / spent chart with the numbers on it — in place of the Robots tile, and opens the Budget page

**Seasons & meetings**
- Set up a future season ahead of time: it's listed under Upcoming seasons and becomes active by itself on its start date. The active season is always the one today falls in (between seasons, the last one stays active)
- Creating or editing a season no longer clears the form when something's wrong, and the error says what to fix
- A meeting day can have several meetings (e.g. 3–5 pm and 6–8 pm) — “+ another time” on that day; the calendar gets one meeting per slot
- Time fields use the device's own time picker (iOS / Android wheels, desktop clock field); the hour / minute dropdowns are only a fallback

**Tasks & templates**
- Task lengths count both ends: a task that takes 4 days starting Thursday is due Sunday, and the Gantt charts show it as 4 days with the bar covering Sunday. Existing template tasks and tasks scheduled after prerequisites keep the due dates and lengths that were entered — their start moves a day later to match
- Standard template and presentation: events run on their real days — Worlds Thursday–Sunday (4 days), week events Saturday–Sunday, district championship Thursday–Saturday — and tasks after another task start the day after it's due. Competitions are dated on their first day

## 1.4.2 — 2026-10-21

- Orders: product links up to 2,000 characters work again (long links were rejected at 300), and so do longer purchase-request justifications
- Clear form errors everywhere: instead of a bare “Invalid input”, they say which field (and which order item) is wrong and why — e.g. “Item 2 (“Swerve module”): Link is too long — 2,000 characters at most.”

## 1.4.1 — 2026-10-21

**Tasks**
- Tasks can be scheduled **after their prerequisites**: give a length and a gap, and the dates are worked out from the last prerequisite's due date. When a prerequisite moves, the task and everything scheduled after it move too. Template tasks timed from another task become these when the template is applied
- Tasks and template tasks have one notes field, **Details** (Markdown). The separate Description is gone: any existing description was moved to the top of the task's details, so nothing is lost. Template CSVs use a `details` column (multi-line Markdown works); older files with `description` still import
- Task links work: /tasks/<id> (and “Open in Tasks” on the Gantt and Fleet pages) opens the Tasks page with that task's card instead of a 404

**Fixes**
- Gantt: tasks with only a start or only a due date no longer break the page; they show on the one date they have
- Colors fixed across the app: about 870 styles written in an older Tailwind syntax (`bg-[--color-surface]`) did nothing under Tailwind v4, so some backgrounds were see-through (e.g. the New Task buttons over the form), borders and dividers fell back to bright lines, and secondary text wasn't gray. They now use the theme colors as intended, in light and dark mode
- Database connections state their SSL mode (verify-full — unchanged behavior), which silences a warning in the server logs

## 1.4.0 — 2026-10-21

**Task dependencies**
- Templates: time a task from **another task in the template** (“due 1 day after Design locked is due”) as well as from events. It moves with that task, becomes its prerequisite, and repeats per competition when that task does (“Strategy debrief — Week1” follows “Event — Week1”). Renames and deletes keep the chain intact
- Templates: pick a task's **prerequisites** in the Add / Edit / Clone dialogs; applying a template now links them on the real tasks (they were dropped before), and Save season as template keeps them
- Tasks: moving a task's due date offers to **move what comes after it** — its dependents and theirs — by the same number of days (finished tasks stay put)
- CSV: new `anchorTaskName` column for tasks timed from another task (anchor `TASK`)

**Standard template**
- New **Standard FRC season** template, built with input from a real team's plan: kickoff prep, game analysis, prototyping and “the purge”, dimensions and design lock, three purchasing waves, a practice drivetrain for early auto work, the build split by sub-team up to Week 0, durability testing and driver practice, Impact Award and pit materials, prep and debrief around each event, and season wrap-up — 16 milestones and 58 tasks
- The standard template can be **presented** (▶ Present on Templates), and its milestone list is generated from the template itself

**Gantt**
- Milestones are marked with a diamond in the sub-team color instead of a dot plus ◆, so rows no longer look double-bulleted (Tasks → Gantt and the presentation)

## 1.3.0 — 2026-10-21

**Tasks**
- Tasks have a **Details** section for longer notes — steps, links, checklists — written in Markdown with formatting buttons (bold, italic, heading, lists, checklist, link, code, quote) and a Preview tab. Details only show when a task is opened and on its create/edit forms, never on cards or lists
- The task card's buttons (Edit / Delete / Close, or Save / Cancel) stay pinned to the bottom while long details and forms scroll behind them
- Tasks → Gantt has a new look: rows in the order things happen with sub-team color dots, shaded weekends, day and week ticks, kickoff / Week 0 / competition / season-end lines, length and due date beside each bar, and a hover card with the full details
- Week 0 is the week before the Week 1 events: the season's Week0 event, else 7 days before Week 1 — worked out from its Week events or, with none, the typical FRC schedule (about seven weeks after kickoff). Template tasks and milestones tied to Week 0 are always added, never skipped

**Templates**
- The task form asks when a task is **due** (days before, on or after kickoff, Week 0, a competition…) and how long it **takes**, and spells out when it starts with this season's real dates. Milestones are just a due date, with no length
- **+ Add task** opens the form in a dialog; Edit and Clone dialogs keep Save / Cancel pinned to the bottom
- Milestones and tasks are listed in the order they happen (milestones by due date, tasks by start), even when they count from different dates — and the CSV export uses the same order
- Hover a milestone or task for its full details (timing in words, example dates, hours, prerequisites, description), and **Clone** any of them to add a similar one quickly
- Template tasks have Markdown details too, copied to the real task when the template is applied (and kept by Clone and Save season as template)
- Works on phones: each row shows the full name with its sub-team, priority, timing and Edit / Clone / Delete underneath

**Present a template**
- **▶ Present** opens full-screen 16:9 slides: the milestones, the whole plan as a Gantt chart, each phase up close, who's busy when, and a checklist of what might be missing. Keyboard, click or swipe to move through it
- Drawn on an example season for illustration: kickoff on the second Sunday of January, Week 2 and Week 4 events, district playoffs in Week 6 and Worlds on the third Saturday of April, with competitions on weekends
- Gantt slides use compact text so about twice as many rows fit; long lists scroll on one slide under a fixed date header. Weekends are shaded, rows have day and week ticks, sub-team colors match the app with a color key on every Gantt slide, and hovering a row shows its full details

## 1.2.0 — 2026-10-16

**Budget**
- Every order has a required budget category, and items can be charged to a different one. Spend is split across categories by item cost, so orders now count toward Robot Parts, Tools and the rest instead of nowhere
- The order page has a Budget card to change categories at any stage (even after arrival); spend already recorded moves with it
- The budget page shows spend in categories with nothing allocated, and an Uncategorized line linking to the orders that still need a category

**Roles**
- Team Admin is now **Buyer**: places approved orders, exports the purchasing spreadsheet, adds tracking and sets item statuses. Buyers can no longer invite people. The Buyer page moved to Orders → Buyer
- Budget Manager is now **Treasurer** (same access)
- Mentor now has the same access as Team Member. Give mentors Team Leadership (or other roles) for more; existing Mentors keep only Team Member access until a Head Mentor adds roles

**Security**
- Upgraded Next.js (16.4.1) and Auth.js (5.0.0-beta.32) for published security fixes
- Email confirmation: new accounts get a confirmation link; Google/Discord only sign in to a password account whose email is confirmed (or that connects them from Profile)
- Forgot password and reset links; change password, change email (confirmed from the new address) and "Sign out of all devices" in Profile → Account & security
- Rate limits on sign-in, registration, team access codes, invites, password resets and photo uploads; team access codes need 12+ characters (Generate makes one)
- Security headers (Content-Security-Policy, no framing, referrer and permissions policies)
- Exports can no longer carry spreadsheet formulas; tool photos must be real JPEG/PNG/WebP files; tool names are escaped when printing barcodes
- Platform tools (environment check, Discord command registration) are for super admins only

**Fixes**
- Scanning several tools in a row no longer asks for camera permission each time (the camera pauses between scans instead of switching off)

## 1.1.1 — 2026-10-14

- Sign in and sign up with Discord. A matching verified email signs into your existing account, and Discord sign-in also connects you for the bot. Google sign-in also matches an existing account by verified email. People who sign up with Google or Discord now pick their team on a "Finish signing up" step
- Audit log for Mentors, Team Leadership, Head Mentors and the Safety Captain: every tool check-out and check-in and every safety report between two dates, with a print view
- Tool locations with their own barcodes (LOC-0001, …): scan a tool and then a location to move it there, or scan a location to put several tools away; print labels for one or all
- Competition pack lists: a master list of tool groups and other items, "Start packing" for any event, and a banner on the Tools page so anyone can help pack by scanning tools into totes and cases. Printable, with what's in each location

## 1.0.1 — 2026-10-13

- Email when someone is approved: new members get a welcome email with their team and roles; founders of newly approved teams get one too

## 1.0.0 — 2026-10-09

First release of FRC Manager.

**Team & access**
- Accounts with roles: Team Member, Build Lead, Inventory Admin, Budget Manager, Safety Captain, Team Admin, Team Leadership, Mentor and Head Mentor — see Settings → Roles explained
- Invite people by email or with a Discord join link, choosing the roles they get
- New teams are approved by super admins (Settings → Team approvals)
- Approve, suspend and delete members (deleted members with history stay as "Former member")

**Planning**
- Seasons with start and end dates, competitions, and meeting schedules that keep the calendar up to date
- Tasks as Kanban (with sticky notes and tap-and-hold dragging on phones), list and Gantt views
- Task templates anchored to kickoff, competitions and season end
- Calendar with subscribable iCal feed and a public schedule page

**Parts, tools & money**
- Inventory with low stock, an order queue and retiring items
- Tools grouped by name, each with its own tag, checkout and condition
- Orders with item IDs, product lookup (Shopify vendors, WCP parts pages, Amazon), drafts, editing, approvals, Team Admin CSV export and tracking
- Budget with committed and actual spend

**Safety & robots**
- Incidents, certifications, inspection checklists and PRECHECK status per robot
- Robot fleet with weights and season archive

**Everywhere**
- Notifications in the app and as push, with quiet hours and per-topic settings
- Discord bot: slash commands, channel updates and account linking
- Installable on iPhone and Android, with per-device app icons and themes
- Each deploy upgrades its own database before going live
