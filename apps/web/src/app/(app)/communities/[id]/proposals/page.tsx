"use client";

import Link from "next/link";
import { Buffer } from "buffer";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ProposalSummaryCard } from "@/components/ProposalSummaryCard";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { SkeletonProposalRow } from "@/components/ui/Skeleton";
import { ScopedProposalEmptyState } from "@/components/community/ScopedProposalEmptyState";
import { PartialHistoryNotice } from "@/components/PartialHistoryNotice";
import { useProposalDiscovery } from "@/hooks/useProposalDiscovery";
import { getCommunity } from "@/lib/community/registry";
import type { CommunityView } from "@/lib/community/types";
import { createReadOnlyGovernorClient } from "@/lib/contracts";
import { parseProposalDescription } from "@/lib/proposal-metadata";
import { graphFromProposals, resolveSupersede } from "@/lib/proposals/supersede";
import {
  ProposalState,
  PROPOSAL_STATE_LABELS,
  PROPOSAL_STATE_ORDER,
} from "@/lib/proposalState";
import { ALL_PROPOSAL_STATES } from "@/lib/proposals/state-filter";
import { useProposalStateQuery } from "@/lib/proposals/useProposalStateQuery";
import { SavedViews } from "@/components/proposals/SavedViews";
import { useWallet } from "@/context/WalletProvider";
import {
  canModerateProposalVisibility,
  filterVisibleProposals,
  hideProposal,
  readHiddenProposals,
  unhideProposal,
  type HiddenProposalRecord,
} from "@/lib/proposals/hidden";

const PAGE_SIZE = 10;
const ALL_STATES = ALL_PROPOSAL_STATES;

function ScopedProposalHistory({ community }: { community: CommunityView }) {
  const governorContract = community.record.governorContract;
  const {
    proposals: discovered,
    loading,
    error,
    empty,
    refresh,
    latestLedger,
    partialHistory = null,
  } = useProposalDiscovery(governorContract);
  const proposals = useMemo(
    () =>
      Array.from(
        new Map(discovered.map((proposal) => [proposal.id, proposal])).values(),
      ),
    [discovered],
  );
  const supersedeGraph = useMemo(() => graphFromProposals(proposals), [proposals]);
  /* Only an unambiguous single replacement earns a marker in the list; a fork
     or a loop is explained on the proposal itself, where there is room for it. */
  const supersededByFor = useCallback(
    (id: string) => {
      const resolved = resolveSupersede(supersedeGraph, id);
      return resolved.kind === "replaced" ? resolved.canonical : null;
    },
    [supersedeGraph],
  );
  const [states, setStates] = useState<
    Record<string, ProposalState | "unavailable">
  >({});
  const [retrying, setRetrying] = useState<string[]>([]);
  const [filter, setFilter] = useProposalStateQuery();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const wallet = useWallet();
  const viewerAddress = wallet?.address ?? null;
  const canModerate = canModerateProposalVisibility(
    viewerAddress,
    community.record.communityOwner,
  );
  const [hiddenMap, setHiddenMap] = useState<Record<string, HiddenProposalRecord>>(() =>
    readHiddenProposals(governorContract),
  );
  const [showHidden, setShowHidden] = useState(false);
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const queryFromUrl = searchParams.get("q") ?? "";
  const [previousUrlQuery, setPreviousUrlQuery] = useState(queryFromUrl);
  const [query, setQuery] = useState(queryFromUrl);
  // Update the controlled input when URL navigation changes q.
  if (previousUrlQuery !== queryFromUrl) {
    setPreviousUrlQuery(queryFromUrl);
    setQuery(queryFromUrl);
    setVisibleCount(PAGE_SIZE);
  }

  function updateQuery(next: string) {
    setQuery(next);
    setVisibleCount(PAGE_SIZE);
    const params = new URLSearchParams(searchParams.toString());
    if (next.trim()) params.set("q", next);
    else params.delete("q");
    const search = params.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  }

  const loadState = useCallback(
    async (proposalId: string) => {
      try {
        const client = createReadOnlyGovernorClient(governorContract);
        const transaction = await client.proposal_state({
          proposal_id: Buffer.from(proposalId, "hex"),
        });
        setStates((current) => ({
          ...current,
          [proposalId]: transaction.result ?? ProposalState.Pending,
        }));
      } catch {
        setStates((current) => ({
          ...current,
          [proposalId]: "unavailable",
        }));
      }
    },
    [governorContract],
  );

  useEffect(() => {
    let active = true;
    void Promise.all(
      proposals.map(async (proposal) => {
        if (!active) return;
        await loadState(proposal.id);
      }),
    );
    return () => {
      active = false;
    };
  }, [loadState, proposals]);

  const availableStates = PROPOSAL_STATE_ORDER.filter((state) =>
    Object.values(states).includes(state),
  );
  const hiddenCount = proposals.filter((proposal) => proposal.id in hiddenMap).length;
  const visibilityFiltered = filterVisibleProposals(proposals, hiddenMap, showHidden);
  const stateFiltered =
    filter === ALL_STATES
      ? visibilityFiltered
      : visibilityFiltered.filter((proposal) => states[proposal.id] === filter);
  const searchTerm = query.trim().toLowerCase();
  const filtered = searchTerm
    ? stateFiltered.filter((proposal) => {
        const parsed = parseProposalDescription(proposal.description ?? "");
        return parsed.kind === "versioned" &&
          (parsed.metadata.title.toLowerCase().includes(searchTerm) ||
            parsed.metadata.summary.toLowerCase().includes(searchTerm));
      })
    : stateFiltered;
  const visible = filtered.slice(0, visibleCount);
  const communityName =
    community.metadata?.name ?? `Community ${community.record.id.slice(0, 8)}`;

  async function retryState(proposalId: string) {
    setRetrying((current) => [...new Set([...current, proposalId])]);
    await loadState(proposalId);
    setRetrying((current) => current.filter((id) => id !== proposalId));
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
        <Link href="/communities" className="hover:text-indigo-300">
          Communities
        </Link>
        <span aria-hidden="true"> / </span>
        <Link
          href={`/communities/${community.record.id}`}
          className="hover:text-indigo-300"
        >
          {communityName}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Proposals</span>
      </nav>

      <h1 className="mt-5 break-words text-2xl font-bold text-slate-100">
        {communityName} proposals
      </h1>
      <p className="mt-2 text-slate-400">
        Public proposal history for this community&apos;s registered Governor.
      </p>
      <p className="mt-2 break-all font-mono text-xs text-slate-500">
        Governor {governorContract}
      </p>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-100">Proposal history</h2>
          {proposals.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-slate-400">
              State
              <select
                aria-label="Filter community proposals by state"
                value={String(filter)}
                onChange={(event) => {
                  setFilter(
                    event.target.value === ALL_STATES
                      ? ALL_STATES
                      : (Number(event.target.value) as ProposalState),
                  );
                  setVisibleCount(PAGE_SIZE);
                }}
                className="min-h-10 rounded-lg border border-slate-700 bg-[#0b0f19] px-3 text-slate-100"
              >
                <option value={ALL_STATES}>All</option>
                {availableStates.map((state) => (
                  <option key={state} value={state}>
                    {PROPOSAL_STATE_LABELS[state]}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="community-proposal-search" className="sr-only">
            Search community proposals
          </label>
          <input
            id="community-proposal-search"
            type="search"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            placeholder="Search proposal titles and summaries"
            className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0b0f19] px-3 text-slate-100 placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => updateQuery("")}
              className="min-h-10 rounded-lg border border-slate-700 px-3 text-sm text-slate-200"
            >
              Clear search
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <SavedViews
            /* Scoped to the registry id rather than the URL segment: the same
               community reached by a different route keeps its presets. */
            scope={community.record.id}
            onApply={() => setVisibleCount(PAGE_SIZE)}
          />
          {hiddenCount > 0 && (
            <button
              type="button"
              aria-pressed={showHidden}
              onClick={() => setShowHidden((current) => !current)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {showHidden ? `Hide hidden (${hiddenCount})` : `Show hidden (${hiddenCount})`}
            </button>
          )}
        </div>

        {loading && proposals.length === 0 && (
          <>
            <LiveStatus className="sr-only">
              Loading community proposal history…
            </LiveStatus>
            <div className="mt-3 space-y-2" aria-hidden="true">
              <SkeletonProposalRow />
              <SkeletonProposalRow />
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-800/70 bg-rose-950/40 p-4 text-sm text-rose-200"
          >
            <p>
              {proposals.length
                ? "More proposal history could not be loaded."
                : "Proposal history is temporarily unavailable."}
            </p>
            <p className="mt-1 text-rose-300">{error}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-3 min-h-11 rounded-lg border border-rose-700 px-3 py-2"
            >
              Retry proposal history
            </button>
          </div>
        )}

        {!loading && !error && empty && (
          <ScopedProposalEmptyState key={community.record.id} community={community} refresh={refresh} />
        )}

        {!loading && !error && !empty && proposals.length === 0 && !partialHistory && (
          <LiveStatus className="mt-3 rounded-lg border border-amber-800/70 bg-amber-950/40 p-5 text-sm text-amber-200">
            Proposal history is incomplete. Earlier events are outside the RPC retention window, so the full history is unavailable here.
          </LiveStatus>
        )}

        {!loading && partialHistory && (
          <PartialHistoryNotice
            state={partialHistory}
            onRetry={() => void refresh()}
          />
        )}

        {!loading && proposals.length > 0 && filtered.length === 0 && (
          <p className="mt-3 text-sm text-slate-400">
            {searchTerm
              ? "No proposals match your search."
              : hiddenCount > 0 && !showHidden && filter === ALL_STATES
                ? "All loaded proposals are currently hidden. Enable \"Show hidden\" to inspect them."
                : "No proposals match this state."}
          </p>
        )}

        {visible.length > 0 && (
          <ul className="mt-3 space-y-2">
            {visible.map((proposal) => {
              const state = states[proposal.id];
              const unavailable = state === "unavailable";
              const isHidden = proposal.id in hiddenMap;
              return (
                <li key={proposal.id} className="space-y-1">
                  <ProposalSummaryCard
                    summary={{
                      proposalId: proposal.id,
                      description: proposal.description,
                      voteEnd: proposal.voteEnd,
                      voteSnapshot: proposal.voteSnapshot,
                    }}
                    currentLedger={latestLedger}
                    showDescription
                    hiddenByOwner={isHidden}
                    supersededBy={supersededByFor(proposal.id)}
                    href={`/communities/${community.record.id}/proposals/${proposal.id}`}
                    stateStatus={
                      unavailable
                        ? "unavailable"
                        : state === undefined
                          ? "loading"
                          : "ready"
                    }
                    stateLabel={
                      typeof state === "number"
                        ? PROPOSAL_STATE_LABELS[state]
                        : undefined
                    }
                    onRetryState={
                      unavailable
                        ? () => void retryState(proposal.id)
                        : undefined
                    }
                    isRetryingState={retrying.includes(proposal.id)}
                    onCopyId={() =>
                      void navigator.clipboard.writeText(proposal.id)
                    }
                  />
                  {canModerate && (
                    <div className="flex justify-end px-1">
                      <button
                        type="button"
                        onClick={() => {
                          const next = isHidden
                            ? unhideProposal(governorContract, {
                                proposalId: proposal.id,
                                actorAddress: viewerAddress,
                                communityOwner: community.record.communityOwner,
                              })
                            : hideProposal(governorContract, {
                                proposalId: proposal.id,
                                actorAddress: viewerAddress,
                                communityOwner: community.record.communityOwner,
                              });
                          setHiddenMap(next);
                        }}
                        className="text-xs text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
                      >
                        {isHidden ? "Unhide proposal" : "Hide from list"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {visibleCount < filtered.length && (
          <AppButton
            tone="secondary"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            className="mt-4"
          >
            Load more proposals
          </AppButton>
        )}
      </section>
    </div>
  );
}

export default function CommunityProposalHistoryPage() {
  const { id = "" } = useParams<{ id: string }>();
  const [community, setCommunity] = useState<CommunityView | null>(null);
  const [status, setStatus] = useState<"loading" | "not-found" | "error">(
    "loading",
  );

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      setStatus("loading");
      setCommunity(null);
      void getCommunity(id)
        .then((result) => {
          if (!active) return;
          if (result.status !== "found") {
            setStatus("not-found");
            return;
          }
          setCommunity(result.community);
        })
        .catch(() => {
          if (active) setStatus("error");
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [id]);

  if (community) return <ScopedProposalHistory community={community} />;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      {status === "loading" ? (
        <LiveStatus>Loading community proposal history…</LiveStatus>
      ) : (
        <section
          role={status === "error" ? "alert" : undefined}
          className="rounded-xl border border-slate-800 bg-[#151b2b] p-6"
        >
          <h1 className="text-xl font-semibold text-slate-100">
            {status === "not-found"
              ? "Community not found"
              : "Community proposal history unavailable"}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {status === "not-found"
              ? "The route community is malformed or is not registered."
              : "The canonical community record could not be loaded."}
          </p>
          <AppLinkButton
            href="/communities"
            tone="primary"
            className="mt-4"
          >
            Browse communities
          </AppLinkButton>
        </section>
      )}
    </div>
  );
}
