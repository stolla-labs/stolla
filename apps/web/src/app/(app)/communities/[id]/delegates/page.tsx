"use client";

import { useParams } from "next/navigation";
import { CommunityDelegatesContent } from "@/components/community/CommunityDelegatesContent";

export default function CommunityDelegatesPage() {
  const params = useParams<{ id: string }>();
  return <CommunityDelegatesContent communityId={params.id} />;
}
