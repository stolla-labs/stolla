"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  evaluateSeasonWindow,
  readSeasonStore,
  type GovernanceSeason,
} from "@/lib/community/season";
import { canEditCommunitySettings } from "@/lib/community/settings";
import { useWallet } from "@/context/WalletProvider";

export function CommunitySeasonBanner({
  communityId,
  communityOwner,
  season: seasonProp,
  nowMs,
}: {
  communityId: string;
  communityOwner?: string | null;
  season?: GovernanceSeason | null;
  nowMs?: number;
}) {
  const { address } = useWallet();
  const isOwner = canEditCommunitySettings(address, communityOwner);

  const season = useMemo(() => {
    if (seasonProp !== undefined) return seasonProp;
    return readSeasonStore(communityId, nowMs).current;
  }, [communityId, nowMs, seasonProp]);

  const windowState = useMemo(
    () => evaluateSeasonWindow(season, nowMs),
    [season, nowMs],
  );

  if (!season) return null;

  const isPreview = windowState.status === "upcoming" && isOwner;
  if (windowState.status !== "active" && !isPreview) {
    return null;
  }

  const proposalsHref = season.tag
    ? `/communities/${communityId}/proposals?q=${encodeURIComponent(season.tag)}`
    : `/communities/${communityId}/proposals`;

  return (
    <section
      aria-label={`Governance season: ${season.name}`}
      className="mt-6 rounded-xl border border-indigo-700/50 bg-indigo-950/30 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-indigo-500/50 bg-indigo-900/60 px-2.5 py-0.5 text-xs font-medium text-indigo-200">
            {isPreview ? "Owner preview (upcoming)" : "Active season"}
          </span>
          <h2 className="text-sm font-semibold text-slate-100">{season.name}</h2>
        </div>
        <span className="font-mono text-xs text-slate-300">
          {season.startDate} to {season.endDate}
        </span>
      </div>

      {windowState.status === "active" ? (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Season progress: {windowState.percent}%</span>
            <span>
              {windowState.remainingDays === 0
                ? "Ends today"
                : `${windowState.remainingDays} day${windowState.remainingDays === 1 ? "" : "s"} remaining`}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Season progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={windowState.percent}
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-800"
          >
            <div
              className="h-full rounded-full bg-indigo-500 transition-all"
              style={{ width: `${windowState.percent}%` }}
            />
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs text-indigo-200">
          Scheduled to open in {windowState.startsInDays} day
          {windowState.startsInDays === 1 ? "" : "s"}. Only owners see this preview before start.
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">
          {season.tag ? `Filter tag: ${season.tag}` : "Season window open for community governance."}
        </span>
        <Link
          href={proposalsHref}
          className="font-medium text-indigo-300 underline underline-offset-2 hover:text-indigo-200"
        >
          {season.tag ? `View "${season.tag}" proposals` : "View season proposals"}
        </Link>
      </div>
    </section>
  );
}
