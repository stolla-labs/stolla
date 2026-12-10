import type { Metadata } from "next";
import {
  CommunityRouteProvider,
  type CommunityRouteState,
} from "@/context/CommunityRouteContext";
import { getCommunityById } from "@/lib/communities/registry";
import { buildCommunityMetadata } from "@/lib/seo";
import { stellarNetwork } from "@/lib/stellar";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ communityId: string }>;
}): Promise<Metadata> {
  const { communityId } = await params;
  const community = getCommunityById(communityId);
  return buildCommunityMetadata({
    community: community
      ? { id: community.id, name: community.name }
      : null,
  });
}

export default async function CommunityDetailLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ communityId: string }>;
}) {
  const { communityId } = await params;
  const community = getCommunityById(communityId);

  const state: CommunityRouteState = community
    ? {
        status: "ready",
        registryId: community.id,
        nftContractId: community.nftContractId,
        governorContractId: community.governorContractId,
        name: community.name,
        metadataState: community.metadataUri ? "loading" : "unavailable",
        network: stellarNetwork,
      }
    : { status: "unavailable" };

  return <CommunityRouteProvider state={state}>{children}</CommunityRouteProvider>;
}
