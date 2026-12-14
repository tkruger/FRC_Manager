"use client";

// The team's "today" (YYYY-MM-DD in its time zone), worked out on the server, so "overdue" on
// the board, list and task cards turns over at the team's midnight — and matches between the
// server's render and the browser's. Without a provider, the viewer's own day is used.

import { createContext, useContext } from "react";
import { localDayKey } from "@/lib/schedule-helpers";

const TodayContext = createContext<string | null>(null);

export function TodayProvider({ todayKey, children }: { todayKey: string; children: React.ReactNode }) {
  return <TodayContext.Provider value={todayKey}>{children}</TodayContext.Provider>;
}

export function useTodayKey(): string {
  return useContext(TodayContext) ?? localDayKey();
}
