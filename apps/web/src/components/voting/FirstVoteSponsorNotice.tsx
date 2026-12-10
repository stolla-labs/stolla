"use client";

import type { SponsorshipEligibility } from "@/lib/voting/fee-sponsorship";

export interface FirstVoteSponsorNoticeProps {
  eligibility: SponsorshipEligibility;
}

export function FirstVoteSponsorNotice({
  eligibility,
}: FirstVoteSponsorNoticeProps) {
  if (eligibility.eligible) {
    return (
      <p
        data-testid="first-vote-sponsor-notice"
        className="mt-2 text-xs text-emerald-300"
      >
        First vote sponsored by {eligibility.sponsorLabel} (once per wallet per community).
      </p>
    );
  }

  if (eligibility.reason === "already_sponsored") {
    return (
      <p
        data-testid="first-vote-sponsor-notice"
        className="mt-2 text-xs text-[color:var(--muted)]"
      >
        First-vote sponsorship already used in this community. Standard network fee applies.
      </p>
    );
  }

  if (eligibility.reason === "exhausted") {
    return (
      <p
        data-testid="first-vote-sponsor-notice"
        className="mt-2 text-xs text-amber-300"
      >
        Sponsor budget exhausted. Your vote will fall back to normal wallet fee signing.
      </p>
    );
  }

  if (eligibility.reason === "mainnet_writes_blocked") {
    return (
      <p
        data-testid="first-vote-sponsor-notice"
        className="mt-2 text-xs text-amber-200"
      >
        Sponsored votes are blocked while mainnet writes are gated.
      </p>
    );
  }

  return null;
}
