// Short-lived signed links for CSV exports. Server-only.
//
// The iPhone home-screen app can't download files and doesn't share its login
// with Safari, so it opens exports in Safari using a link that carries its own
// proof of access: who asked, which team, which export, and an expiry, signed
// with AUTH_SECRET (see signed-link.ts).

import { createSignedToken, verifySignedToken } from "@/lib/signed-link";

export interface ExportScope {
  userId: string;
  teamId: string;
  /** One order's items… */
  order?:  string;
  /** …or every order on an Orders tab */
  view?:   "open" | "mine" | "all";
}

const PURPOSE = "order-export";

export function createExportToken(scope: ExportScope): string {
  return createSignedToken(PURPOSE, scope);
}

/** The scope if the token is genuine and unexpired, otherwise null. */
export function verifyExportToken(token: string): ExportScope | null {
  const data = verifySignedToken(PURPOSE, token);
  if (!data || typeof data.userId !== "string" || typeof data.teamId !== "string") return null;
  return {
    userId: data.userId,
    teamId: data.teamId,
    order:  typeof data.order === "string" ? data.order : undefined,
    view:   data.view === "open" || data.view === "mine" || data.view === "all" ? data.view : undefined,
  };
}
