import { redirect } from "next/navigation";
import { auth, mustSetUpTwoFactor, pendingTwoFactor } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SetupRequired } from "./SetupRequired";

export const metadata = { title: "Set up two-factor — FRC Manager" };

/** The only page open to someone who must have two-factor on and is out of time (lib/security/two-factor-rules.ts) */
export default async function TwoFactorSetupPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const { callbackUrl: v } = await searchParams;
  const next = typeof v === "string" && /^\/(?![/\\])/.test(v) && !v.startsWith("/two-factor") ? v : "/dashboard";
  const must = await mustSetUpTwoFactor();
  if (!must && await pendingTwoFactor()) redirect("/two-factor");
  // Turning it on re-renders this page signed in: it stays, so the backup codes aren't lost
  const id = must ?? (await auth())?.user?.id;
  if (!id) redirect("/login");
  const me = await prisma.user.findUniqueOrThrow({
    where:  { id },
    select: { email: true, password: true, isSuperAdmin: true, twoFactor: { select: { enabledAt: true } }, _count: { select: { twoFactorBackupCodes: true } } },
  });
  return (
    <SetupRequired next={next} email={me.email} superAdmin={me.isSuperAdmin} must={!!must}
      on={!!me.twoFactor?.enabledAt} backupLeft={me._count.twoFactorBackupCodes} hasPassword={!!me.password} />
  );
}
