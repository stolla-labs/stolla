"use client";

import { useParams } from "next/navigation";
import { CommunityDetailContent } from "@/components/community/CommunityDetailContent";

export default function CommunityDetailPage() {
  const params = useParams<{ id: string }>();
  return <CommunityDetailContent communityId={params.id} />;
}
