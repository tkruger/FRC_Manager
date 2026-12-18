"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { SUBTEAM_OPTIONS } from "@/lib/schedule-helpers";

const STORAGE_KEY = "frc-tasks-mine";
/** Scrum view on this device: a picker for anyone's (or any sub-team's) tasks instead of Mine / All */
const SCRUM_KEY = "frc-tasks-scrum";

function readStore(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* private window */ }
}

const TABS = [
  {
    label: "Kanban",
    baseHref: "/tasks?view=kanban",
    match: (p: string, v: string) => p === "/tasks" && (v === "kanban" || v === ""),
  },
  {
    label: "Gantt",
    baseHref: "/tasks/gantt",
    match: (p: string) => p.startsWith("/tasks/gantt"),
  },
  {
    label: "List",
    baseHref: "/tasks?view=list",
    match: (p: string, v: string) => p === "/tasks" && v === "list",
  },
  {
    label: "Projects",
    baseHref: "/tasks/projects",
    match: (p: string) => p.startsWith("/tasks/projects"),
  },
];

function PersonIcon({ className }: { className?: string }) {
  return (
    <svg className={cn("w-4 h-4", className)} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
    </svg>
  );
}

function PeopleIcon({ className }: { className?: string }) {
  return (
    <svg className={cn("w-4 h-4", className)} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
    </svg>
  );
}

export function TasksTabBar({ people = [] }: { people?: { id: string; name: string }[] }) {
  const router      = useRouter();
  const pathname    = usePathname();
  const searchParams = useSearchParams();
  const view        = searchParams.get("view") ?? "";
  const who         = searchParams.get("who");
  const showMineOnly = !who && searchParams.get("mine") !== "0";
  // On Projects, "mine" is the projects I own, started or have tasks in
  const onProjects   = pathname.startsWith("/tasks/projects");
  const noun         = onProjects ? "projects" : "tasks";
  // Read after mounting (the server can't know it); a person's link with ?who= turns it on
  const [scrum, setScrum] = useState(false);

  // On mount: if URL has no explicit mine param, apply saved preference
  useEffect(() => {
    if (readStore(SCRUM_KEY) === "1" || who) setScrum(true);
    const stored = readStore(STORAGE_KEY);
    if (stored === "0" && searchParams.get("mine") === null && !who) {
      // Saved preference is "all tasks" but URL is using the default (mine)
      const params = new URLSearchParams(searchParams.toString());
      params.set("mine", "0");
      router.replace(`${pathname}?${params.toString()}`);
    }
    // If stored is null or "1" and URL has no param, default (mine=on) is already correct
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function tabHref(base: string) {
    const sep = base.includes("?") ? "&" : "?";
    if (who) return `${base}${sep}who=${encodeURIComponent(who)}`;
    if (showMineOnly) return base;
    return `${base}${sep}mine=0`;
  }

  /** "me", "all", a person's id or "sub:<TEAM>" */
  function show(choice: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("who");
    params.delete("mine");
    if (choice === "all") {
      writeStore(STORAGE_KEY, "0");
      params.set("mine", "0");
    } else if (choice === "me") {
      writeStore(STORAGE_KEY, null);
    } else {
      // Someone else's (not remembered: next time it's Mine or All again)
      params.set("who", choice);
    }
    const qs = params.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`);
  }

  function toggleScrum() {
    const on = !scrum;
    setScrum(on);
    writeStore(SCRUM_KEY, on ? "1" : null);
    // Turning it off while looking at someone else's: back to Mine or All
    if (!on && who) show(readStore(STORAGE_KEY) === "0" ? "all" : "me");
  }

  const pickerValue = who ?? (showMineOnly ? "me" : "all");
  // A link to someone who has left the team: still shown, by its id
  const known = !who || who.startsWith("sub:") || people.some((p) => p.id === who);

  return (
    <div className="flex items-center justify-between gap-2 border-b border-(--color-border)">
      {/* View tabs (scroll sideways on a narrow phone rather than wrap) */}
      <div className="flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {TABS.map((tab) => {
          const active = tab.match(pathname, view);
          return (
            <Link
              key={tab.label}
              href={tabHref(tab.baseHref)}
              className={`shrink-0 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                active
                  ? "text-(--color-primary) border-(--color-primary) bg-(--color-surface-overlay)"
                  : "text-(--color-text-secondary) border-transparent hover:text-(--color-text-primary) hover:bg-(--color-surface-overlay)"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2 py-1 pr-1">
        {/* Scrum view: pick anyone's tasks (remembered on this device) */}
        <button
          type="button"
          role="switch"
          aria-checked={scrum}
          onClick={toggleScrum}
          title={scrum ? "Scrum view is on — turn off to go back to Mine / All" : "Scrum view: pick anyone's or any sub-team's tasks"}
          className="flex items-center gap-1.5 rounded-md px-1 py-1 text-xs font-medium text-(--color-text-secondary) hover:text-(--color-text-primary)"
        >
          <span className={cn("relative block h-4 w-7 rounded-full transition-colors", scrum ? "bg-(--color-primary)" : "bg-(--color-border-strong)")}>
            <span className={cn("absolute left-0 top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform", scrum ? "translate-x-3.5" : "translate-x-0.5")} />
          </span>
          Scrum
        </button>

        {scrum ? (
          <select
            value={pickerValue}
            onChange={(e) => show(e.target.value)}
            aria-label={`Whose ${noun}`}
            className={cn(
              "max-w-[9.5rem] sm:max-w-[14rem] rounded-md border px-2 py-1.5 text-xs font-semibold bg-(--color-surface)",
              pickerValue === "all"
                ? "border-(--color-border) text-(--color-text-primary)"
                : "border-(--color-primary) text-(--color-primary)"
            )}
          >
            <option value="me">My {noun}</option>
            <option value="all">All {noun}</option>
            {!known && <option value={who!}>Someone not on the team</option>}
            {people.length > 0 && (
              <optgroup label="People">
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            )}
            <optgroup label="Sub-teams">
              {SUBTEAM_OPTIONS.map((o) => <option key={o.value} value={`sub:${o.value}`}>{o.label}</option>)}
            </optgroup>
          </select>
        ) : (
          /* My tasks / All tasks toggle — persisted in localStorage */
          <button
            onClick={() => show(showMineOnly ? "all" : "me")}
            title={showMineOnly ? `Showing my ${noun} — click to show all` : `Showing all ${noun} — click to show mine only`}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all border",
              showMineOnly
                ? "border-(--color-primary) text-(--color-primary) bg-(--color-primary)/10"
                : "border-(--color-border) text-(--color-text-secondary) hover:border-(--color-border-strong) hover:text-(--color-text-primary)"
            )}
          >
            {showMineOnly
              ? <PersonIcon className="shrink-0" />
              : <PeopleIcon className="shrink-0" />}
            {/* Phones: just "Mine" / "All", so four tabs fit */}
            <span className="sm:hidden">{showMineOnly ? "Mine" : "All"}</span>
            <span className="hidden sm:inline">{showMineOnly ? `My ${noun}` : `All ${noun}`}</span>
          </button>
        )}
      </div>
    </div>
  );
}
