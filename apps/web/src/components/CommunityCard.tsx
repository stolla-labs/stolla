"use client";

import { CommunityAvatar } from "@/components/CommunityAvatar";
import { CommunityActivityBadge } from "@/components/community/CommunityActivityBadge";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { useCommunityMembership } from "@/hooks/useCommunityMembership";
import { useCommunityWatchlist } from "@/hooks/useCommunityWatchlist";
import {
  membershipLabel,
} from "@/lib/community/membership";
import type { CommunityView } from "@/lib/community/types";
import { readCommunityBranding } from "@/lib/community/branding";
import { truncateMiddle } from "@/lib/truncate";

const MEMBERSHIP_STYLES: Record<
  "member" | "non_member" | "unknown",
  string
> = {
  member: "border-emerald-800/80 bg-emerald-950/50 text-emerald-200",
  non_member: "border-slate-700 bg-slate-900/60 text-slate-400",
  unknown: "border-amber-800/70 bg-amber-950/40 text-amber-200",
};

export function CommunityCard({ community }: { community: CommunityView }) {
  const { metadata, metadataError, record, governance } = community;
  const name = metadata?.name ?? `Community ${truncateMiddle(record.id, 8, 6)}`;
  const membership = useCommunityMembership(record.nftContract);
  const membershipText = membershipLabel(membership);
  const watchlist = useCommunityWatchlist();
  const watched = watchlist.isWatched(record.id);
  const branding = readCommunityBranding(record.id);
  const accentStyle = branding?.accentColor
    ? {
        backgroundColor: branding.accentColor,
        color: branding.accentTextColor ?? "#ffffff",
        borderColor: branding.accentColor,
      }
    : undefined;

  return (
    <article className="flex h-full min-w-0 flex-col rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-5">
      {branding?.coverImageUrl && (
        <div className="mb-3 overflow-hidden rounded-lg border border-slate-800 bg-[#0b0f19]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={branding.coverImageUrl}
            alt={`${name} cover`}
            className="aspect-[3/1] w-full object-cover"
          />
        </div>
      )}
      <div className="flex min-w-0 items-start gap-3">
        <CommunityAvatar
          communityId={record.id}
          name={name}
          logo={metadata?.logo}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-start gap-2">
            <h2 className="break-words text-lg font-semibold text-slate-100 [overflow-wrap:anywhere]">
              {name}
            </h2>
            <CommunityActivityBadge activity={community.activity} />
            {membershipText &&
            (membership === "member" ||
              membership === "non_member" ||
              membership === "unknown") ? (
              <span
                data-testid="community-membership"
                data-membership={membership}
                className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-medium leading-4 ${MEMBERSHIP_STYLES[membership]}`}
              >
                {membershipText}
              </span>
            ) : null}
          </div>
          <p
            className="mt-0.5 break-all font-mono text-xs text-shell-muted"
            title={record.id}
          >
            {truncateMiddle(record.id, 10, 8)}
          </p>
        </div>
      </div>

      {metadata ? (
        <p
          className="mt-4 line-clamp-3 break-words text-sm leading-6 text-slate-400 [overflow-wrap:anywhere]"
          title={metadata.description}
        >
          {metadata.description}
        </p>
      ) : (
        <p className="mt-4 text-sm text-amber-300" role="status">
          Metadata unavailable. The verified registry record is still shown.
          {metadataError ? (
            <span className="sr-only"> {metadataError}</span>
          ) : null}
        </p>
      )}

      <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 text-sm">
        <div className="min-w-0">
          <dt className="text-xs text-shell-muted">Proposal threshold</dt>
          <dd className="mt-1 break-words text-slate-200">
            {governance.proposalThreshold ?? "Unavailable"}{" "}
            {governance.proposalThreshold ? "NFT votes" : ""}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-shell-muted">Quorum</dt>
          <dd className="mt-1 break-words text-slate-200">
            {governance.quorum ?? "Unavailable"}{" "}
            {governance.quorum ? "NFT votes" : ""}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-shell-muted">Voting delay</dt>
          <dd className="mt-1 break-words text-slate-200">
            {governance.votingDelay ?? "Unavailable"}{" "}
            {governance.votingDelay !== null ? "ledgers" : ""}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-shell-muted">Voting period</dt>
          <dd className="mt-1 break-words text-slate-200">
            {governance.votingPeriod ?? "Unavailable"}{" "}
            {governance.votingPeriod !== null ? "ledgers" : ""}
          </dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap gap-2">
        <AppLinkButton
          href={`/communities/${record.id}`}
          aria-label={`View ${name} community details`}
          tone="primary"
          style={accentStyle}
          className="sm:self-start"
        >
          View community
        </AppLinkButton>
        {watchlist.connected && (
          <AppButton
            tone="secondary"
            onClick={() => watchlist.toggle(record.id, name)}
            aria-pressed={watched}
            aria-label={
              watched
                ? `Stop watching ${name} (not a membership action)`
                : `Watch ${name} to follow its proposals (not a membership action)`
            }
          >
            {watched ? "Watching" : "Watch"}
          </AppButton>
        )}
      </div>
    </article>
  );
}
