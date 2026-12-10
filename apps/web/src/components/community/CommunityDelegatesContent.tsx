"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useWallet } from "@/context/WalletProvider";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import {
  DELEGATE_STATEMENT_MAX_LENGTH,
  fetchDelegatesLeaderboard,
  filterAndSortDelegates,
  readDelegateStatements,
  saveDelegateStatement,
  type DelegateLeaderboardEntry,
  type DelegateSortField,
  type DelegateStatementRecord,
  type NftDelegatesClient,
} from "@/lib/community/delegates";
import { rememberRecentDelegate } from "@/lib/community/recent-delegates";
import type { Community } from "@/lib/community/types";
import { truncateMiddle } from "@/lib/truncate";

export function CommunityDelegatesContent({
  communityId,
  client,
}: {
  communityId: string;
  client?: NftDelegatesClient;
}) {
  const registry = useCommunityRegistry();
  const { address } = useWallet();
  const [community, setCommunity] = useState<Community | null>(null);
  const [entries, setEntries] = useState<DelegateLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<DelegateSortField>("power");
  const [statements, setStatements] = useState<
    Record<string, DelegateStatementRecord>
  >(() => readDelegateStatements(communityId));
  const [expandedStatements, setExpandedStatements] = useState<
    Record<string, boolean>
  >({});
  const [statementInput, setStatementInput] = useState("");
  const [statementError, setStatementError] = useState<string | null>(null);
  const [statementStatus, setStatementStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await registry.get(communityId);
      if (detail.status !== "found") {
        setCommunity(null);
        setEntries([]);
        setError(
          detail.status === "malformed"
            ? detail.message
            : "Community could not be found.",
        );
        return;
      }
      setCommunity(detail.community);
      const leaderboard = await fetchDelegatesLeaderboard({
        nftContractId: detail.community.record.nftContract,
        client,
      });
      setEntries(leaderboard);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load delegates for this community.",
      );
    } finally {
      setLoading(false);
    }
  }, [client, communityId, registry]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visibleEntries = useMemo(
    () =>
      filterAndSortDelegates(entries, {
        query,
        sortBy,
        statements,
      }),
    [entries, query, sortBy, statements],
  );

  function handleSaveStatement() {
    setStatementError(null);
    setStatementStatus(null);
    try {
      const next = saveDelegateStatement(communityId, address ?? "", statementInput);
      setStatements(next);
      setStatementStatus("Delegate statement updated.");
    } catch (err: unknown) {
      setStatementError(
        err instanceof Error ? err.message : "Could not save statement.",
      );
    }
  }

  const communityName =
    community?.metadata?.name ?? `Community ${truncateMiddle(communityId, 8, 6)}`;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
        <Link href="/communities" className="hover:text-indigo-300">
          Communities
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href={`/communities/${communityId}`} className="hover:text-indigo-300">
          {communityName}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Delegates</span>
      </nav>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">
            {communityName} delegates
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Leaderboard of addresses holding delegated voting power in this community.
          </p>
        </div>
        <AppLinkButton href={`/community?community=${communityId}`} tone="primary">
          Manage your delegation
        </AppLinkButton>
      </div>

      {loading && (
        <div className="mt-6 space-y-2" aria-hidden="true">
          <LiveStatus className="sr-only">Loading community delegates…</LiveStatus>
          <Skeleton variant="shimmer" className="h-16 w-full" />
          <Skeleton variant="shimmer" className="h-16 w-full" />
        </div>
      )}

      {error && (
        <section
          role="alert"
          className="mt-6 rounded-xl border border-rose-800/70 bg-rose-950/40 p-5"
        >
          <p className="text-sm text-rose-200">{error}</p>
          <AppButton type="button" tone="danger" className="mt-3" onClick={() => void load()}>
            Retry
          </AppButton>
        </section>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title="No active delegates yet"
            action={
              <AppLinkButton href={`/community?community=${communityId}`} tone="primary">
                Claim &amp; self-delegate
              </AppLinkButton>
            }
          >
            Membership NFTs only gain voting power after the holder delegates (to themselves or a trusted community delegate). Delegate your votes to appear first on this leaderboard.
          </EmptyState>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="delegate-search" className="sr-only">
              Search delegates by address or statement
            </label>
            <input
              id="delegate-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by address or statement"
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0b0f19] px-3 text-sm text-slate-100"
            />
            <label className="flex items-center gap-2 text-xs text-slate-300">
              Sort by
              <select
                aria-label="Sort delegates by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DelegateSortField)}
                className="min-h-10 rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 text-sm text-slate-100"
              >
                <option value="power">Voting power</option>
                <option value="delegators">Delegators</option>
              </select>
            </label>
          </div>

          <ul className="mt-4 space-y-3">
            {visibleEntries.map((entry, idx) => {
              const stmt = statements[entry.address];
              const isOpen = Boolean(expandedStatements[entry.address]);
              return (
                <li
                  key={entry.address}
                  className="rounded-xl border border-slate-800 bg-[#151b2b] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-400">
                          #{idx + 1}
                        </span>
                        <span
                          className="font-mono text-sm font-medium text-slate-100"
                          title={entry.address}
                        >
                          {truncateMiddle(entry.address, 8, 6)}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Voting power:{" "}
                        <span className="font-mono text-indigo-300">
                          {entry.votingPower.toString()}
                        </span>{" "}
                        · Delegators:{" "}
                        <span className="font-mono text-slate-200">
                          {entry.delegatorCount}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {stmt && (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedStatements((prev) => ({
                              ...prev,
                              [entry.address]: !prev[entry.address],
                            }))
                          }
                          className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                        >
                          {isOpen ? "Hide statement" : "View statement"}
                        </button>
                      )}
                      <AppLinkButton
                        href={`/community?community=${communityId}`}
                        tone="secondary"
                        onClick={() => rememberRecentDelegate(entry.address)}
                      >
                        Delegate
                      </AppLinkButton>
                    </div>
                  </div>
                  {stmt && isOpen && (
                    <p className="mt-3 rounded-lg border border-slate-800 bg-[#0b0f19] p-3 text-xs text-slate-300">
                      {stmt.statement}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {address && (
        <section
          aria-labelledby="publish-statement-heading"
          className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
        >
          <h2 id="publish-statement-heading" className="font-semibold text-slate-100">
            Your delegate statement
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Share a short governance platform note alongside your Stellar address (max{" "}
            {DELEGATE_STATEMENT_MAX_LENGTH} characters).
          </p>
          <textarea
            aria-label="Delegate statement"
            rows={2}
            maxLength={DELEGATE_STATEMENT_MAX_LENGTH}
            value={statementInput}
            onChange={(e) => setStatementInput(e.target.value)}
            placeholder="Priorities, voting cadence, and conflict-of-interest disclosure..."
            className="mt-3 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
          {statementError && (
            <p role="alert" className="mt-2 text-xs text-rose-300">
              {statementError}
            </p>
          )}
          {statementStatus && (
            <p role="status" className="mt-2 text-xs text-emerald-300">
              {statementStatus}
            </p>
          )}
          <AppButton
            type="button"
            tone="secondary"
            className="mt-3"
            onClick={handleSaveStatement}
          >
            Save statement
          </AppButton>
        </section>
      )}
    </div>
  );
}
