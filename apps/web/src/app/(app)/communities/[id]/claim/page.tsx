"use client";

import { useParams } from "next/navigation";
import { CommunityClaimContent } from "@/components/community/CommunityClaimContent";

export default function CommunityClaimPage() {
  const params = useParams<{ id: string }>();
  return <CommunityClaimContent communityId={params.id} />;
}
