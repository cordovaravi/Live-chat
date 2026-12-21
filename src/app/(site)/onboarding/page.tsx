import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { games } from "@/lib/queries";
import { getViewer } from "@/lib/session";
import { ProfileForm } from "@/components/ProfileForm";

export const metadata: Metadata = { title: "Set up your profile", robots: { index: false } };
type Props = { searchParams: Promise<{ next?: string }> };

export default async function OnboardingPage({ searchParams }: Props) {
  const v = await getViewer();
  const raw = (await searchParams).next ?? "/";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/";
  if (!v) redirect("/signin");
  if (v.profile) redirect(next);
  const suggested = (v.email.split("@")[0] ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  return (
    <div className="mx-auto mt-4 max-w-md">
      <h1 className="mb-1 text-2xl font-extrabold">One quick step</h1>
      <p className="mb-6 text-sm text-muted">Pick your handle. You can go live straight after this.</p>
      <ProfileForm
        mode="create"
        next={next}
        games={(await games()).map((g) => ({ slug: g.slug, name: g.name }))}
        initial={{ handle: suggested.length >= 3 ? suggested : "", displayName: v.name || suggested, mainGame: null, bio: "", isCreator: next.startsWith("/studio"), ageConfirmed: false }}
      />
    </div>
  );
}
