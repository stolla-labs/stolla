"use client";

import { useParams } from "next/navigation";
import { ClaimPageView } from "@/components/community/ClaimPageView";

export default function ClaimPage() {
  const { communityId } = useParams<{ communityId: string }>();
  return <ClaimPageView communityId={communityId} />;
}
