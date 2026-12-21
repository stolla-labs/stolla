"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useOptionalWallet } from "@/context/WalletProvider";
import {
  ANALYTICS_RANGES,
  aggregateCreatorAnalytics,
  canViewCreatorAnalytics,
  serializeCreatorAnalyticsCsv,
  type AnalyticsRange,
  type CreatorAnalyticsInput,
} from "@/lib/community/creator-analytics";
import { loadCreatorAnalyticsInput } from "@/lib/community/creator-analytics-load";
import { formatLedgerDuration } from "@/lib/community/governanceDisplay";
import { downloadFile } from "@/lib/proposal-export";

export type CreatorAnalyticsPanelProps = {
  communityId: string;
  owner: string;
  nftContractId: string;
  governorContractId: string;
  createdAtLedger: number;
  viewerAddress?: string | null;
  loadInput?: (community: {
    nftContractId: string;
    governorContractId: string;
    createdAtLedger: number;
  }) => Promise<CreatorAnalyticsInput>;
};

const RANGE_LABELS: Record<AnalyticsRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  all: "All",
};

export function CreatorAnalyticsPanel({
  communityId,
  owner,
  nftContractId,
  governorContractId,
  createdAtLedger,
  viewerAddress,
  loadInput,
}: CreatorAnalyticsPanelProps) {
  const wallet = useOptionalWallet();
  const viewer = viewerAddress !== undefined ? viewerAddress : wallet?.address ?? null;
  const allowed = canViewCreatorAnalytics(viewer, owner);

  const [range, setRange] = useState<AnalyticsRange>("all");
  const [input, setInput] = useState<CreatorAnalyticsInput | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loader = loadInput ?? loadCreatorAnalyticsInput;
      setInput(
        await loader({
          nftContractId,
          governorContractId,
          createdAtLedger,
        }),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Creator analytics could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [createdAtLedger, governorContractId, loadInput, nftContractId]);

  useEffect(() => {
    if (!allowed) return;
    const timeout = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [allowed, load]);

  const snapshot = useMemo(
    () => (input ? aggregateCreatorAnalytics(input, range) : null),
    [input, range],
  );

  if (!allowed) return null;

  function exportCsv() {
    if (!input || !snapshot) return;
    downloadFile(
      serializeCreatorAnalyticsCsv(input, snapshot),
      `stolla-creator-analytics-${communityId.slice(0, 8)}-${range}.csv`,
      "text/csv",
    );
  }

  const maxMembers = Math.max(
    1,
    ...(snapshot?.membersOverTime.map((point) => point.members) ?? [1]),
  );

  return (
    <section
      aria-labelledby="creator-analytics-title"
      className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      data-testid="creator-analytics-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div>
          <h2 id="creator-analytics-title" className="font-semibold text-slate-100">
            Creator analytics
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Membership growth and voter turnout for this community. Visible to the owner only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Analytics date range">
          {ANALYTICS_RANGES.map((value) => (
            <AppButton
              key={value}
              type="button"
              size="sm"
              tone={range === value ? "primary" : "secondary"}
              aria-pressed={range === value}
              onClick={() => setRange(value)}
            >
              {RANGE_LABELS[value]}
            </AppButton>
          ))}
        </div>
      </div>

      {loading && (
        <div className="mt-4 space-y-2" aria-busy="true">
          <LiveStatus className="sr-only">Loading creator analytics…</LiveStatus>
          <Skeleton variant="shimmer" className="h-10 w-full rounded-lg" />
          <Skeleton variant="shimmer" className="h-10 w-full rounded-lg" />
        </div>
      )}

      {!loading && error && (
        <div className="mt-4 rounded-lg border border-amber-800/70 bg-amber-950/40 p-4">
          <p className="text-sm text-amber-200">{error}</p>
          <AppButton type="button" tone="danger" size="sm" className="mt-3" onClick={() => void load()}>
            Retry analytics
          </AppButton>
        </div>
      )}

      {!loading && !error && snapshot && (
        <>
          <p className="mt-4 text-xs text-slate-400" data-testid="creator-analytics-freshness">
            {snapshot.freshnessLabel}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-500">
            {snapshot.caveats.map((caveat) => (
              <li key={caveat}>{caveat}</li>
            ))}
          </ul>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Stat label="Members" value={String(snapshot.currentMembers)} testId="analytics-members" />
            <Stat
              label="Active voters / eligible"
              value={`${snapshot.activeVoters} / ${snapshot.eligible} (${snapshot.turnoutPercent}%)`}
              testId="analytics-turnout"
            />
            <Stat
              label="Proposal pass rate"
              value={`${snapshot.proposalPassRatePercent}% (${snapshot.passedProposalCount}/${snapshot.closedProposalCount} closed)`}
              testId="analytics-pass-rate"
            />
            <Stat
              label="Median time to first vote"
              value={
                snapshot.medianTimeToFirstVoteLedgers === null
                  ? "0"
                  : `${snapshot.medianTimeToFirstVoteLedgers} ledgers (${formatLedgerDuration(Math.round(snapshot.medianTimeToFirstVoteLedgers)) ?? "n/a"})`
              }
              testId="analytics-first-vote"
            />
          </dl>

          <div className="mt-5">
            <h3 className="text-sm font-medium text-slate-200">Members over time</h3>
            <ol className="mt-3 space-y-2" data-testid="analytics-members-series">
              {snapshot.membersOverTime.map((point) => (
                <li key={`${point.ledger}-${point.members}`} className="flex items-center gap-3 text-xs text-slate-300">
                  <span className="w-28 shrink-0 font-mono text-slate-500">L{point.ledger}</span>
                  <span
                    className="h-2 rounded bg-indigo-500"
                    style={{ width: `${Math.max(8, (point.members / maxMembers) * 100)}%` }}
                    aria-hidden="true"
                  />
                  <span>{point.members}</span>
                </li>
              ))}
            </ol>
          </div>

          {snapshot.empty && (
            <div
              className="mt-5 rounded-lg border border-slate-800 bg-[#0b0f19] p-4"
              data-testid="creator-analytics-empty"
            >
              <p className="text-sm text-slate-300">
                This community has no members or votes yet. Invite people and mint the first memberships to start the series.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <AppLinkButton href={`/communities/${communityId}?invite=1`} tone="primary" size="sm">
                  Invite members
                </AppLinkButton>
                <AppLinkButton href={`/community?community=${communityId}`} tone="secondary" size="sm">
                  Claim or mint membership
                </AppLinkButton>
              </div>
            </div>
          )}

          <div className="mt-4">
            <AppButton type="button" tone="secondary" size="sm" onClick={exportCsv}>
              Export CSV
            </AppButton>
          </div>
        </>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-100" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}
