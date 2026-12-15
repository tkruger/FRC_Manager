// Who can use the data transfer page, and where importing is allowed. Server-only.

import { auth } from "@/lib/auth";
import { isTestSite } from "@/lib/test-site";

/** The signed-in Head Mentor and their team, or null for anyone else */
export async function headMentor(): Promise<{ userId: string; teamId: string } | null> {
  const session = await auth();
  if (!session?.user?.teamId || !session.user.roles.includes("HEAD_MENTOR")) return null;
  return { userId: session.user.id, teamId: session.user.teamId };
}

/**
 * Importing only adds to the test site (or a local copy) — never the real one, so a zip can't
 * put test data among the team's real tools by mistake. Production refuses it whatever the
 * host or TEST_SITE says.
 */
export async function importAllowed(): Promise<boolean> {
  if (process.env.VERCEL_ENV === "production") return false;
  if (process.env.NODE_ENV === "development") return true;
  return isTestSite();
}

/**
 * The request came from this site's own pages (a form on another site can't post here with
 * the person's login)
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
