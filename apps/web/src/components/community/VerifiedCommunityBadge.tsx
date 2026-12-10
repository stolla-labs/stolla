"use client";

import Link from "next/link";
import {
  VERIFIED_BADGE_DISCLAIMER,
  VERIFIED_CRITERIA_PATH,
  isVerifiedCommunity,
} from "@/lib/community/verified";

interface VerifiedCommunityBadgeProps {
  communityId: string;
  allowlist?: readonly string[];
}

export function VerifiedCommunityBadge({
  communityId,
  allowlist,
}: VerifiedCommunityBadgeProps) {
  if (!isVerifiedCommunity(communityId, allowlist)) {
    return null;
  }

  return (
    <Link
      href={VERIFIED_CRITERIA_PATH}
      data-testid="verified-community-badge"
      title={VERIFIED_BADGE_DISCLAIMER}
      aria-label="Verified community. View Stolla verification criteria."
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-700/80 bg-sky-950/60 px-2 py-0.5 text-[11px] font-medium leading-4 text-sky-200 transition-colors hover:border-sky-500 hover:text-white"
    >
      <span aria-hidden="true">✓</span>
      <span>Verified</span>
    </Link>
  );
}
