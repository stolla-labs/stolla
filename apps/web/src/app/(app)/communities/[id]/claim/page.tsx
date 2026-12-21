"use client";

import { useParams } from "next/navigation";
import { ClaimPageView } from "@/components/community/ClaimPageView";

export default function ClaimPage() {
  const { id } = useParams<{ id: string }>();
  return <ClaimPageView communityId={id} />;
}
