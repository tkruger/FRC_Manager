// Full auth — Node.js runtime only (API routes, server components).
// Middleware uses auth.config.ts instead to avoid the Edge crypto restriction.
import NextAuth, { CredentialsSignin, type Session } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Discord from "next-auth/providers/discord";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authConfig } from "@/lib/auth.config";
import { withImpliedRoles } from "@/lib/rbac";
import type { Role } from "@/generated/prisma";
import { rateLimitAll, clearRateLimit } from "@/lib/security/rate-limit";
import { ipFrom } from "@/lib/security/request";
import { needsCode } from "@/lib/security/two-factor";
import { mustSetUpNow } from "@/lib/security/two-factor-rules";

/** Too many password attempts — the sign-in form shows a "wait a few minutes" message */
class TooManyAttempts extends CredentialsSignin {
  code = "rate_limited";
}

/** Compared against when the email has no account, so a miss takes as long as a wrong password */
const DUMMY_HASH = "$2b$12$y3eYX2Vhqe.Hn5I1MhZis.UuI.aMu.semPoBen352uE.f5ppW11G6";

/** Discord sign-in uses the bot's application (DISCORD_APPLICATION_ID) plus its OAuth2 client secret */
const DISCORD_CLIENT_ID     = process.env.DISCORD_CLIENT_ID ?? process.env.DISCORD_APPLICATION_ID;
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;

/** Sign-in methods besides email and password that this deployment has set up */
export function oauthProviders(): ("google" | "discord")[] {
  return [
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? ["google" as const] : []),
    ...(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET ? ["discord" as const] : []),
  ];
}

/**
 * Signing in with Discord also links the account for the Discord bot (slash commands,
 * DMs), unless either side is already linked.
 */
async function linkDiscordForBot(userId: string, discordUserId: string, discordUsername: string | null) {
  try {
    const taken = await prisma.discordLink.findFirst({
      where:  { OR: [{ userId }, { discordUserId }] },
      select: { id: true },
    });
    if (!taken) await prisma.discordLink.create({ data: { userId, discordUserId, discordUsername } });
  } catch (e) {
    console.warn("[auth] Couldn't link Discord for the bot:", e);
  }
}

/** The database host this deployment talks to (never the password) */
function databaseHost(): string {
  try { return new URL(process.env.DATABASE_URL ?? "").hostname || "(not set)"; } catch { return "(invalid URL)"; }
}

const nextAuth = NextAuth({
  ...authConfig,
  events: {
    linkAccount({ user, account, profile }) {
      if (account.provider === "discord" && user.id) {
        const username = (profile as { username?: string } | undefined)?.username ?? null;
        return linkDiscordForBot(user.id, account.providerAccountId, username);
      }
    },
    // Google and Discord have already verified the email of an account they create
    async createUser({ user }) {
      if (user.id) await prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } }).catch(() => {});
    },
    // One line in the server logs per sign-in: which database and deployment served it
    // (Vercel → project → Logs). Helps confirm each environment uses its own database.
    // The user id, not their email, so logs hold no personal details.
    signIn({ user, account }) {
      console.info(
        `[auth] sign-in user ${user.id ?? "unknown"} via ${account?.provider ?? "?"} ` +
        `— database ${databaseHost()} — ${process.env.VERCEL_ENV ?? "local"}` +
        (process.env.VERCEL_TARGET_ENV && process.env.VERCEL_TARGET_ENV !== process.env.VERCEL_ENV ? ` (${process.env.VERCEL_TARGET_ENV})` : "") +
        (process.env.VERCEL_GIT_COMMIT_REF ? ` @ ${process.env.VERCEL_GIT_COMMIT_REF}` : ""),
      );
    },
  },
  callbacks: {
    ...authConfig.callbacks,
    // Google and Discord accounts sign in (and match an existing account by email) only
    // with an email address the provider has verified
    async signIn({ account, profile }) {
      if (account?.provider === "discord") {
        const p = profile as { email?: string | null; verified?: boolean } | undefined;
        if (!p?.email || !p.verified) return "/login?error=DiscordEmail";
      }
      if (account?.provider === "google") {
        const p = profile as { email?: string | null; email_verified?: boolean } | undefined;
        if (!p?.email || p.email_verified === false) return "/login?error=GoogleEmail";
      }
      if (account && account.type !== "credentials" && profile?.email) {
        // Matching by email links this Google/Discord account into an existing FRC Manager
        // account. Only allow that when the existing account has proven it owns the email
        // (otherwise someone could register the address first and capture the real owner's
        // sign-ins). Already-linked accounts and signed-in users connecting from Profile are
        // fine: Auth.js links those to the account itself, not by email.
        const linked = await prisma.account.findUnique({
          where:  { provider_providerAccountId: { provider: account.provider, providerAccountId: account.providerAccountId } },
          select: { id: true },
        });
        // Auth.js would connect it to whoever the session cookie belongs to: not before their code is given
        if (!linked && await pendingTwoFactor()) return "/two-factor";
        if (!linked && !(await auth())?.user?.id) {
          const existing = await prisma.user.findFirst({
            where:  { email: { equals: profile.email, mode: "insensitive" } },
            select: { password: true, emailVerified: true },
          });
          if (existing?.password && !existing.emailVerified) return "/login?error=LinkNeedsVerify";
        }
      }
      return true;
    },
    // Roles, team and status used to be frozen into the JWT at sign-in, so a suspended
    // member (or one whose roles were removed) kept access until the token expired.
    // Re-read them on every server-side session check. (The Edge proxy keeps using
    // auth.config.ts, which only checks that a session exists.)
    async jwt(params) {
      const token = await authConfig.callbacks.jwt(params);
      if (!token?.id) return token;
      const user = await prisma.user.findUnique({
        where:  { id: token.id as string },
        select: {
          status: true, teamId: true, isSuperAdmin: true, sessionVersion: true, roles: { select: { role: true } },
          team: { select: { status: true } }, twoFactor: { select: { enabledAt: true } }, twoFactorDueAt: true,
        },
      });
      if (!user || user.status === "SUSPENDED" || user.status === "DENIED") return null;
      // Password changes, resets and "sign out everywhere" bump sessionVersion: sessions
      // from before that stop working. (Sessions from before this check count as version 0.)
      if (params.user) { token.sv = user.sessionVersion; token.at = Date.now(); }
      else if ((token.sv ?? 0) !== user.sessionVersion) return null;
      // Two-factor on and no code given yet, whichever way they signed in: the session carries nothing,
      // and auth() below doesn't return it at all
      token.twoFactorPending = !!user.twoFactor?.enabledAt && await needsCode(token.id as string, (token.at as number | undefined) ?? 0);
      // Has to have it on and is out of time: the same, until they've set it up
      token.twoFactorSetup = user.status === "ACTIVE" && (user.isSuperAdmin || user.team?.status === "ACTIVE") && mustSetUpNow(user);
      if (token.twoFactorSetup) token.twoFactorPending = true;
      if (token.twoFactorPending) {
        token.teamId = undefined;
        token.roles = [];
        token.isSuperAdmin = token.pendingTeam = false;
        return token;
      }
      // The team goes on the session only for an approved member of an approved team. Every API
      // route and server action scopes by session.user.teamId, so someone who has only asked to
      // join (or whose team is still waiting for approval) must not carry it: they'd be able to
      // read and change that team's data. `pendingTeam` tells the app to show the waiting screen.
      const member = user.status === "ACTIVE" && !!user.teamId && user.team?.status === "ACTIVE";
      token.teamId = member ? user.teamId! : undefined;
      token.pendingTeam = !!user.teamId && !member;
      token.status = user.status;
      // Effective roles (withImpliedRoles — no role implies another right now)
      token.roles  = member ? withImpliedRoles(user.roles.map((r) => r.role)) : [];
      token.isSuperAdmin = user.status === "ACTIVE" && user.isSuperAdmin;
      return token;
    },
  },
  adapter: PrismaAdapter(prisma),
  providers: [
    // Only include Google if both credentials are present — avoids the
    // "Missing required parameter: client_id" error when env vars aren't set.
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [Google({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          // Google verifies email addresses (checked in signIn above), so an existing
          // FRC Manager account with the same email signs in with Google too
          allowDangerousEmailAccountLinking: true,
        })]
      : []),
    ...(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET
      ? [Discord({
          clientId: DISCORD_CLIENT_ID,
          clientSecret: DISCORD_CLIENT_SECRET,
          // Discord now adds iss=https://discord.com to its callback (RFC 9207). Without this,
          // Auth.js checks it against its placeholder issuer and rejects the sign-in.
          issuer: "https://discord.com",
          // Discord verifies email addresses (checked in signIn above), so an existing
          // FRC Manager account with the same email signs in with Discord too
          allowDangerousEmailAccountLinking: true,
          // prompt=none skips Discord's consent screen after the first time
          authorization: { params: { scope: "identify email", prompt: "none" } },
        })]
      : []),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const email    = typeof credentials?.email === "string" ? credentials.email.trim().slice(0, 254) : "";
        const password = typeof credentials?.password === "string" ? credentials.password.slice(0, 200) : "";
        if (!email || !password) return null;

        // 10 tries per email and 50 per IP every 15 minutes
        const emailKey = `login:email:${email.toLowerCase()}`;
        const allowed = await rateLimitAll([
          [emailKey, 10, 15 * 60],
          [`login:ip:${ipFrom(request.headers)}`, 50, 15 * 60],
        ]);
        if (!allowed) throw new TooManyAttempts();

        const user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
          include: { roles: true },
        });

        const valid = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
        if (!user || !user.password || !valid) return null;
        if (user.status !== "ACTIVE") return null;
        await clearRateLimit(emailKey);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          teamId: user.teamId,
          roles: user.roles.map((r: { role: Role }) => r.role),
          displayMode: user.displayMode,
        };
      },
    }),
  ],
});

export const { handlers, signIn, signOut } = nextAuth;

/** The signed-in person's session. Null until they've given their two-factor code, or set it up if they must. */
export async function auth(): Promise<Session | null> {
  const session = await nextAuth.auth();
  return session?.user?.twoFactorPending ? null : session;
}

/** The id of someone who has signed in but still has to give their two-factor code (or set it up) */
export async function pendingTwoFactor(): Promise<string | null> {
  const session = await nextAuth.auth();
  return session?.user?.twoFactorPending ? session.user.id : null;
}

/** The id of someone who must set up two-factor before anything else */
export async function mustSetUpTwoFactor(): Promise<string | null> {
  const session = await nextAuth.auth();
  return session?.user?.twoFactorSetup ? session.user.id : null;
}
