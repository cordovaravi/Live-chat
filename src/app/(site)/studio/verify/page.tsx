import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SITE } from "@/lib/config";
import { verificationSnapshot } from "@/lib/kyc/guard";
import { getViewer } from "@/lib/session";
import { VerifyWizard } from "./VerifyWizard";

export const metadata: Metadata = { title: "Verify your identity", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function VerifyPage() {
  const v = await getViewer();
  if (!v) redirect("/signin?next=/studio/verify");
  if (!v.profile) redirect("/onboarding?next=/studio/verify");
  if (!v.profile.is_creator) redirect("/account?creator=1");
  return (
    <div className="mx-auto max-w-2xl">
      <VerifyWizard initial={await verificationSnapshot(v.userId)} siteName={SITE.name} testMode={(process.env.KYC_PROVIDER ?? "mock") === "mock"} />
    </div>
  );
}
