// Which Discord servers and channels a team may use. Server-only.
//
// Every team shares one bot, so the bot can see every team's server. Without these checks, anyone who
// knew another team's server or channel ID could connect it: read its channel names, post in it, or
// take over its slash commands. So: a server belongs to one team, connecting one takes someone who
// manages it on Discord, and a team only posts in its own servers' channels.

import { prisma } from "@/lib/prisma";
import { discordRequest, explainDiscordError } from "@/lib/discord";

/** A Discord ID (server, channel, person): only digits, so it can't be anything else in an address */
export const isDiscordId = (v: unknown): v is string => typeof v === "string" && /^\d{15,25}$/.test(v);

const ADMINISTRATOR = BigInt(0x8), MANAGE_GUILD = BigInt(0x20);

/** The person's own Discord account: the one they sign in with, else the one linked with /link */
async function discordIdOf(userId: string): Promise<string | null> {
  const [account, link] = await Promise.all([
    prisma.account.findFirst({ where: { userId, provider: "discord" }, select: { providerAccountId: true } }),
    prisma.discordLink.findFirst({ where: { userId, revokedAt: null }, select: { discordUserId: true } }),
  ]);
  return account?.providerAccountId ?? link?.discordUserId ?? null;
}

const reason = (e: unknown) => explainDiscordError(e instanceof Error ? e.message : String(e));

/** Why this team can't connect this server, or null when it can. */
export async function serverProblem(guildId: string, teamId: string, userId: string): Promise<string | null> {
  if (!isDiscordId(guildId)) return "That isn't a server ID — right-click the server in Discord → Copy Server ID (17 to 20 digits).";
  const taken = await prisma.discordConfig.findFirst({ where: { guildId, active: true, teamId: { not: teamId } }, select: { id: true } });
  if (taken) return "That server is already connected to another team on FRC Manager. Disconnect it there first, or contact the FRC Manager admins.";
  // Already this team's: nothing to prove again
  if (await prisma.discordConfig.findFirst({ where: { guildId, active: true, teamId }, select: { id: true } })) return null;

  const me = await discordIdOf(userId);
  if (!me) return "Connect your own Discord account first (Settings → Profile → Connect Discord), so we can check that you manage that server.";
  try {
    const guild = await discordRequest(`/guilds/${guildId}`) as { owner_id: string; roles: { id: string; permissions: string }[] };
    if (guild.owner_id === me) return null;
    const member = isDiscordId(me)
      ? await discordRequest(`/guilds/${guildId}/members/${me}`).catch(() => null) as { roles: string[] } | null
      : null;
    // The @everyone role has the server's own ID
    const mine = new Set([guildId, ...(member?.roles ?? [])]);
    const can = member ? guild.roles.filter((r) => mine.has(r.id)).reduce((p, r) => p | BigInt(r.permissions), BigInt(0)) : BigInt(0);
    if (can & (ADMINISTRATOR | MANAGE_GUILD)) return null;
    return "Your Discord account doesn't manage that server. Ask someone with Manage Server there (who's also a Head Mentor, Team Leadership or Integration Admin here) to connect it.";
  } catch (e) {
    return `Couldn't check that server: ${reason(e)}`;
  }
}

/** Why one of these channels can't be used, or null when they're all in this server */
export async function channelProblem(guildIds: string[], channelIds: (string | null | undefined)[]): Promise<string | null> {
  const wanted = [...new Set(channelIds.filter((c): c is string => !!c))];
  const odd = wanted.find((c): boolean => !isDiscordId(c));
  if (odd) return `“${odd.slice(0, 40)}” isn't a channel ID — right-click the channel in Discord → Copy Channel ID.`;
  for (const id of wanted) {
    try {
      const c = await discordRequest(`/channels/${id}`) as { guild_id?: string };
      if (!c.guild_id || !guildIds.includes(c.guild_id)) return `Channel ${id} isn't in your team's server.`;
    } catch (e) {
      return `Channel ${id}: ${reason(e)}`;
    }
  }
  return null;
}
