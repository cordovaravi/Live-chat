import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { enabledSocialProviders } from "@/lib/auth";
import { getViewer } from "@/lib/session";
import { SignInForm } from "./SignInForm";
import { SITE } from "@/lib/config";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
type Props = { searchParams: Promise<{ next?: string }> };

export default async function SignInPage({ searchParams }: Props) {
  const v = await getViewer();
  const raw = (await searchParams).next ?? "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
  if (v) redirect(v.profile ? next : `/onboarding?next=${encodeURIComponent(next)}`);
  return (
    <div className="mx-auto mt-6 max-w-sm">
      <h1 className="mb-1 text-2xl font-extrabold">Sign in to {SITE.name}</h1>
      <p className="mb-6 text-sm text-muted">Watch without an account. Sign in to ask questions in chat, follow, support creators or go live.</p>
      <SignInForm providers={enabledSocialProviders} next={next} />
    </div>
  );
}
