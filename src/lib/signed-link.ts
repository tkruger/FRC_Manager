// Short-lived signed links. Server-only.
//
// The iPhone home-screen app doesn't share its login with Safari (or the in-app browser window),
// so files it opens there — order CSV exports, the packing checklist PDF — use a link that carries
// its own proof of access: what it's for, who asked, and an expiry, signed with AUTH_SECRET.

import crypto from "crypto";

const TTL_MS = 5 * 60_000;

function secret() {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

/** The purpose is part of what's signed, so a token for one kind of link can't open another */
function sign(purpose: string, payload: string) {
  return crypto.createHmac("sha256", secret()).update(`${purpose}:${payload}`).digest("base64url");
}

export function createSignedToken(purpose: string, data: object): string {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + TTL_MS })).toString("base64url");
  return `${payload}.${sign(purpose, payload)}`;
}

/** The signed data if the token is genuine, for this purpose and unexpired; otherwise null */
export function verifySignedToken(purpose: string, token: string): Record<string, unknown> | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(purpose, payload));
  const given    = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<string, unknown>;
    if (!data || typeof data !== "object" || typeof data.exp !== "number" || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}
