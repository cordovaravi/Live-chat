import type { Metadata } from "next";
import { Overlay } from "./Overlay";

export const metadata: Metadata = { title: "Overlay", robots: { index: false, follow: false } };

export default async function OverlayPage({ params }: { params: Promise<{ key: string }> }) {
  return <Overlay overlayKey={(await params).key} />;
}
