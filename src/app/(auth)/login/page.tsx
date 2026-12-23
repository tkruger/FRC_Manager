import { redirect } from "next/navigation";
import { oauthProviders, pendingTwoFactor } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  // Signed in, but the two-factor code is still to come
  if (!error && await pendingTwoFactor()) redirect(`/two-factor${typeof callbackUrl === "string" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`);
  return <LoginForm providers={oauthProviders()} oauthError={error} />;
}
