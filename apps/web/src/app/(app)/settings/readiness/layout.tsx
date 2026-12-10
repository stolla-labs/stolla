import type { Metadata } from "next";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = buildNoIndexMetadata("Readiness Settings");

export default function ReadinessSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
