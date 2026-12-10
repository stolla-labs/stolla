import type { Metadata } from "next";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = buildNoIndexMetadata("Community Settings");

export default function CommunitySettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
