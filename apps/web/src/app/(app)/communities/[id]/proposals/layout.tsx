import type { Metadata } from "next";
import { loadCommunitySeoMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return loadCommunitySeoMetadata(id, "proposals");
}

export default function CommunityProposalsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
