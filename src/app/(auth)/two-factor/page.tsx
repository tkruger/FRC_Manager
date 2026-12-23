import { redirect } from "next/navigation";
import { auth, mustSetUpTwoFactor, pendingTwoFactor } from "@/lib/auth";
import { TwoFactorForm } from "./TwoFactorForm";

export const metadata = { title: "Two-factor authentication — FRC Manager" };

/** Every sign-in comes through here: people with two-factor on give their code, everyone else goes straight on */
export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  const { callbackUrl: v } = await searchParams;
  // Same-site paths only
  const next = typeof v === "string" && /^\/(?![/\\])/.test(v) && !v.startsWith("/two-factor") ? v : "/dashboard";
  if (await mustSetUpTwoFactor()) redirect(`/two-factor/setup?callbackUrl=${encodeURIComponent(next)}`);
  if (!await pendingTwoFactor()) redirect((await auth())?.user ? next : "/login");
  return <TwoFactorForm next={next} />;
}
