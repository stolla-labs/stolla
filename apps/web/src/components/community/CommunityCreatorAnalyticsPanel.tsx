"use client";

import { useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { useWallet } from "@/context/WalletProvider";
import {
  canViewCreatorAnalytics,
  computeCreatorAnalytics,
  fetchCommunityCreatorAnalyticsRaw,
  serializeCreatorAnalyticsCsv,
  type AnalyticsProposalSample,
  type AnalyticsVoteSample,
  type AnalyticsWindowRange,
} from "@/lib/community/creatorAnalytics";

function formatDurationSeconds(seconds: number | null): string {
  if (seconds === null) return "N/A";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
}

export function CommunityCreatorAnalyticsPanel({
  communityId,
  communityOwner,
  nftContractId,
  governorContractId,
  fixtureData,
}: {
  communityId: string;
  communityOwner: string;
  nftContractId: string;
  governorContractId: string;
  fixtureData?: {
    memberCount: number;
    proposals: AnalyticsProposalSample[];
    votes: AnalyticsVoteSample[];
    nowMs?: number;
  };
}) {
  const { address } = useWallet();
  const allowed = canViewCreatorAnalytics(address, communityOwner);
  const [range, setRange] = useState<AnalyticsWindowRange>("30d");
  const [fetchedRaw, setFetchedRaw] = useState<{
    memberCount: number;
    proposals: AnalyticsProposalSample[];
    votes: AnalyticsVoteSample[];
  } | null>(null);
  const raw = fixtureData ?? fetchedRaw;
  const [loading, setLoading] = useState(allowed && !fixtureData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed || fixtureData) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetchCommunityCreatorAnalyticsRaw({ nftContractId, governorContractId })
        .then((data) => {
          if (active) setFetchedRaw(data);
        })
        .catch((err: unknown) => {
          if (active) {
            setError(
              err instanceof Error ? err.message : "Could not load creator analytics.",
            );
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [allowed, fixtureData, governorContractId, nftContractId]);

  const report = useMemo(() => {
    if (!raw) return null;
    return computeCreatorAnalytics({
      memberCount: raw.memberCount,
      proposals: raw.proposals,
      votes: raw.votes,
      range,
      nowMs: fixtureData?.nowMs,
    });
  }, [fixtureData?.nowMs, range, raw]);

  if (!allowed) return null;

  function handleExportCsv() {
    if (!report) return;
    const csv = serializeCreatorAnalyticsCsv(report);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stolla-analytics-${communityId.slice(0, 8)}-${range}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-labelledby="creator-analytics-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="creator-analytics-heading"
            className="text-lg font-semibold text-slate-100"
          >
            Creator analytics (owner only)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Track member turnout, proposal pass rate, and time-to-first-vote.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["7d", "30d", "all"] as const).map((windowOption) => (
            <button
              key={windowOption}
              type="button"
              aria-pressed={range === windowOption}
              onClick={() => setRange(windowOption)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium uppercase ${
                range === windowOption
                  ? "border-indigo-500 bg-indigo-950/60 text-indigo-200"
                  : "border-slate-700 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {windowOption}
            </button>
          ))}
          {report && (
            <AppButton type="button" tone="secondary" onClick={handleExportCsv}>
              Export CSV
            </AppButton>
          )}
        </div>
      </div>

      {loading && (
        <p className="mt-4 text-sm text-slate-400">Loading analytics…</p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-rose-300">
          {error}
        </p>
      )}

      {!loading && !error && report && (
        <>
          <dl className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3">
              <dt className="text-xs text-slate-400">Members</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-slate-100">
                {report.memberCount}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3">
              <dt className="text-xs text-slate-400">Active voter turnout</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-indigo-300">
                {report.turnoutPercent}%{" "}
                <span className="text-xs text-slate-400">
                  ({report.activeVoters}/{report.memberCount})
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3">
              <dt className="text-xs text-slate-400">Proposal pass rate</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-emerald-300">
                {report.passRatePercent}%{" "}
                <span className="text-xs text-slate-400">
                  ({report.passedProposals}/{report.decidedProposals})
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3">
              <dt className="text-xs text-slate-400">Median first vote</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-slate-100">
                {formatDurationSeconds(report.medianTimeToFirstVoteSeconds)}
              </dd>
            </div>
          </dl>

          {report.memberCount === 0 && report.totalProposals === 0 ? (
            <div className="mt-4 rounded-lg border border-slate-800 bg-[#0b0f19] p-4 text-xs text-slate-300">
              <p>No member mints or governance proposals recorded yet. Share your invite link or mint your first member NFT to start measuring turnout.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <AppLinkButton href={`/community?community=${communityId}`} tone="primary">
                  Mint membership NFT
                </AppLinkButton>
                <AppLinkButton href={`/communities/${communityId}/settings`} tone="secondary">
                  Share invite link
                </AppLinkButton>
              </div>
            </div>
          ) : report.series.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="border-b border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-4">Date</th>
                    <th className="py-1.5 pr-4">Proposals created</th>
                    <th className="py-1.5">Votes cast</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {report.series.map((point) => (
                    <tr key={point.date}>
                      <td className="py-1.5 pr-4 font-mono">{point.date}</td>
                      <td className="py-1.5 pr-4 font-mono">{point.proposalsCreated}</td>
                      <td className="py-1.5 font-mono">{point.votesCast}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <p className="mt-4 text-xs text-slate-500">
            Updated {report.generatedAt.slice(0, 19).replace("T", " ")} UTC.{" "}
            {report.partialHistoryNote}
          </p>
        </>
      )}
    </section>
  );
}
