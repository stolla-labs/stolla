"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@/context/WalletProvider";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { QuorumProgress } from "@/components/QuorumProgress";
import { VoteActions } from "@/components/VoteActions";
import { VoteReceipt, type VoteReceiptProps } from "@/components/VoteReceipt";
import type { VoteType } from "@/components/voteOptions.mjs";
import {
  createGovernorClient,
  createReadOnlyGovernorClient,
  createReadOnlyNftClient,
} from "@/lib/contracts";
import { ProposalState } from "@/lib/bindings/community-governor/src";
import { PROPOSAL_STATE_LABELS } from "@/lib/proposalState";
import { contractIds } from "@/lib/stellar";
import { Skeleton, SkeletonStat } from "@/components/ui/Skeleton";
import { parseProposalId } from "@/lib/proposals";
import { useTransactionLifecycle } from "@/hooks/useTransactionLifecycle";
import { TransactionLifecycleDisplay } from "@/components/TransactionLifecycleDisplay";
import { truncateMiddle } from "@/lib/truncate";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import type { CommunityView } from "@/lib/community/types";

function shortenAddress(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}
import { fetchVoteTotals, type VoteTotals } from "@/lib/proposal-events";
import { fmt, pct } from "@/lib/voteDisplay";
import { PartialHistoryNotice } from "@/components/PartialHistoryNotice";
import { useProposalDiscovery } from "@/hooks/useProposalDiscovery";
import { ProposalMetadataDisplay } from "@/components/proposal/ProposalMetadataDisplay";
import { SupersedeNotice } from "@/components/proposal/SupersedeNotice";
import {
  ProposalOutcomeSummary,
  proposalCanonicalPath,
} from "@/components/proposal/ProposalOutcomeSummary";
import { graphFromProposals } from "@/lib/proposals/supersede";
import { LEDGER_TIME_ASSUMPTION_NOTE } from "@/lib/community/governanceDisplay";
import { formatProposalDeadlineEstimate } from "@/lib/proposalDeadline";
import { emitAnalytics } from "@/lib/analytics";
import { SelfDelegateCallout } from "@/components/community/SelfDelegateCallout";
import { VotingPowerCompositionDisplay } from "@/components/community/VotingPowerCompositionDisplay";


type ProposalResult = {
  id: string;
  state: string;
  hasVoted: boolean | null;
};

export default function ProposalDetailPage({
  proposalId,
  community,
}: {
  proposalId?: string;
  community?: CommunityView;
} = {}) {
  const params = useParams<{ id?: string; proposalId?: string }>();
  const proposalIdHex = proposalId ?? params.proposalId ?? params.id ?? "";
  const governorContractId =
    community?.record.governorContract ?? contractIds.governor;
  const nftContractId = community?.record.nftContract ?? contractIds.nft;
  const backHref = community
    ? `/communities/${community.record.id}/proposals`
    : "/proposals";
  const communityName =
    community?.metadata?.name ??
    (community ? `Community ${truncateMiddle(community.record.id)}` : null);
  const isValidId = parseProposalId(proposalIdHex) !== null;
  const {
    proposals: discoveredProposals,
    latestLedger,
    partialHistory = null,
    refresh: refreshDiscovery,
  } = useProposalDiscovery(governorContractId || undefined);
  const proposalDescription = discoveredProposals.find(
    (candidate) => candidate.id.toLowerCase() === proposalIdHex.toLowerCase(),
  )?.description;
  /* The reverse link cannot be stored: a Governor description is immutable, so
     the older proposal never learns about its replacement. It is derived from
     the same discovered history this page already has. */
  const supersedeGraph = useMemo(
    () => graphFromProposals(discoveredProposals),
    [discoveredProposals],
  );
  const { address, signTransaction } = useWallet();
  const [result, setResult] = useState<ProposalResult | null>(null);
  const [loadErrorId, setLoadErrorId] = useState<string | null>(null);
  const [reason, setReason] = useState("Support");
  const [status, setStatus] = useState<string | null>(null);
  const [proposer, setProposer] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const [voteReceipt, setVoteReceipt] = useState<
    (VoteReceiptProps & { governor: string; voter: string }) | null
  >(null);
  const [totals, setTotals] = useState<VoteTotals | null>(null);
  const [quorum, setQuorum] = useState<bigint | null>(null);
  const [totalsError, setTotalsError] = useState<string | null>(null);
  const [totalsIncomplete, setTotalsIncomplete] = useState(false);
  const [snapshotLedger, setSnapshotLedger] = useState<number | null>(null);
  const [deadlineLedger, setDeadlineLedger] = useState<number | null>(null);
  const deadlineEstimate = formatProposalDeadlineEstimate(
    deadlineLedger,
    latestLedger,
    snapshotLedger,
  );
  const [snapshotStatus, setSnapshotStatus] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");
  const [deadlineStatus, setDeadlineStatus] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");
  const [votingPower, setVotingPower] = useState<bigint | null>(null);
  const [userBalance, setUserBalance] = useState<number | null>(null);
  const [userDelegate, setUserDelegate] = useState<string | null>(null);
  const [votingPowerStatus, setVotingPowerStatus] = useState<
    "disconnected" | "loading" | "ready" | "unavailable"
  >("disconnected");

  const loadProposal = useCallback(async () => {
    const proposalId = parseProposalId(proposalIdHex);
    if (!proposalId || !governorContractId) {
      throw new Error("Proposal unavailable");
    }
    // Read paths must not depend on a connected wallet; an empty publicKey
    // breaks AssembledTransaction simulation on some SDK paths.
    const readOnlyClient = createReadOnlyGovernorClient(governorContractId);
    const client = address
      ? createGovernorClient({
          publicKey: address,
          signTransaction,
          contractId: governorContractId,
        })
      : readOnlyClient;

    setSnapshotStatus("loading");
    setDeadlineStatus("loading");

    const [stateTx, votedTx, snapshotTx, voteResult] = await Promise.all([
      readOnlyClient.proposal_state({ proposal_id: proposalId }),
      address
        ? client.has_voted({ proposal_id: proposalId, account: address })
        : Promise.resolve(null),
      readOnlyClient.proposal_snapshot({ proposal_id: proposalId }).catch(() => null),
      fetchVoteTotals(proposalIdHex, governorContractId).catch((error: unknown) => ({
        totals: {
          for: BigInt(0),
          against: BigInt(0),
          abstain: BigInt(0),
          total: BigInt(0),
        },
        incomplete: true,
        error:
          error instanceof Error
            ? error.message
            : "Vote history could not be loaded.",
      })),
    ]);

    setTotals(voteResult.error ? null : voteResult.totals);
    setTotalsIncomplete(voteResult.incomplete);
    setTotalsError(voteResult.error ?? null);

    const snapshotValue = snapshotTx?.result;
    if (snapshotValue !== undefined && snapshotValue !== null) {
      setSnapshotLedger(snapshotValue);
      setSnapshotStatus("ready");
      try {
        const qTx = await client.quorum({ ledger: snapshotValue });
        setQuorum(qTx.result ?? null);
      } catch {
        setQuorum(null);
      }
    } else {
      setSnapshotLedger(null);
      setSnapshotStatus("unavailable");
      setQuorum(null);
    }

    // Independent reads — one failure must not hide other proposal information.
    readOnlyClient
      .proposal_deadline({ proposal_id: proposalId })
      .then((tx) => {
        if (tx.result === undefined || tx.result === null) {
          setDeadlineLedger(null);
          setDeadlineStatus("unavailable");
          return;
        }
        setDeadlineLedger(tx.result);
        setDeadlineStatus("ready");
      })
      .catch(() => {
        setDeadlineLedger(null);
        setDeadlineStatus("unavailable");
      });

    readOnlyClient
      .proposal_proposer({ proposal_id: proposalId })
      .then((tx) => setProposer(tx.result ?? null))
      .catch(() => setProposer(null));

    return {
      id: proposalIdHex,
      state: PROPOSAL_STATE_LABELS[stateTx.result ?? ProposalState.Pending],
      hasVoted: votedTx ? Boolean(votedTx.result) : null,
    };
  }, [address, governorContractId, proposalIdHex, signTransaction]);

  /* Lightweight refresh for live updates. It throws on any failure so the
     last good totals and quorum stay on screen. */
  const refreshLive = useCallback(async () => {
    const proposalId = parseProposalId(proposalIdHex);
    if (!proposalId || !governorContractId) {
      throw new Error("Proposal unavailable");
    }
    const readOnlyClient = createReadOnlyGovernorClient(governorContractId);
    const voteClient = address
      ? createGovernorClient({
          publicKey: address,
          signTransaction,
          contractId: governorContractId,
        })
      : null;
    const [stateTx, votedTx, voteResult] = await Promise.all([
      readOnlyClient.proposal_state({ proposal_id: proposalId }),
      voteClient && address
        ? voteClient.has_voted({ proposal_id: proposalId, account: address })
        : Promise.resolve(null),
      fetchVoteTotals(proposalIdHex, governorContractId),
    ]);
    if (voteResult.error) throw new Error(voteResult.error);
    let nextQuorum: bigint | null | undefined;
    if (snapshotLedger !== null) {
      const qTx = await readOnlyClient.quorum({ ledger: snapshotLedger });
      nextQuorum = qTx.result ?? null;
    }
    setTotals(voteResult.totals);
    setTotalsIncomplete(voteResult.incomplete);
    setTotalsError(null);
    if (nextQuorum !== undefined) setQuorum(nextQuorum);
    const state = PROPOSAL_STATE_LABELS[stateTx.result ?? ProposalState.Pending];
    setResult((prev) =>
      prev && prev.id === proposalIdHex
        ? {
            ...prev,
            state,
            hasVoted: votedTx ? Boolean(votedTx.result) : prev.hasVoted,
          }
        : prev,
    );
  }, [address, governorContractId, proposalIdHex, signTransaction, snapshotLedger]);

  const {
    lastUpdatedAt,
    failed: refreshFailed,
    refreshNow,
    markUpdated,
  } = useVisiblePolling({
    enabled: result?.id === proposalIdHex && result.state === "Active",
    poll: refreshLive,
  });

  useEffect(() => {
    if (!isValidId) return;
    let active = true;

    // The async loader owns its independent loading sub-states.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadProposal()
      .then((data) => {
        if (!active) return;
        setLoadErrorId(null);
        setResult(data);
        markUpdated();
      })
      .catch(() => {
        if (active) setLoadErrorId(proposalIdHex);
      });

    return () => {
      active = false;
    };
  }, [isValidId, loadProposal, markUpdated, proposalIdHex]);

  const loadVotingPower = useCallback(async () => {
    if (!address || !nftContractId) {
      setVotingPower(null);
      setUserBalance(null);
      setUserDelegate(null);
      setVotingPowerStatus(address ? "unavailable" : "disconnected");
      return;
    }

    setVotingPowerStatus("loading");
    setVotingPower(null);

    try {
      const client = createReadOnlyNftClient(nftContractId);
      const [votesTx, balanceTx, delegateTx] = await Promise.all([
        client.get_votes({ account: address }),
        typeof client.balance === "function"
          ? client.balance({ account: address }).catch(() => null)
          : Promise.resolve(null),
        typeof client.get_delegate === "function"
          ? client.get_delegate({ account: address }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setVotingPower(votesTx.result ?? BigInt(0));
      setUserBalance(balanceTx?.result !== undefined && balanceTx?.result !== null ? Number(balanceTx.result) : null);
      setUserDelegate(delegateTx?.result ?? null);
      setVotingPowerStatus("ready");
      try {
        const balTx = await client.balance({ account: address });
        setUserBalance(balTx.result ?? 0);
      } catch {
        setUserBalance(null);
      }
    } catch {
      setVotingPower(null);
      setUserBalance(null);
      setUserDelegate(null);
      setVotingPowerStatus("unavailable");
    }
  }, [address, nftContractId]);

  useEffect(() => {
    let active = true;

    void (async () => {
      if (!address || !nftContractId) {
        if (!active) return;
        setVotingPower(null);
        setUserBalance(null);
        setUserDelegate(null);
        setVotingPowerStatus(address ? "unavailable" : "disconnected");
        return;
      }

      setVotingPowerStatus("loading");
      setVotingPower(null);

      try {
        const client = createReadOnlyNftClient(nftContractId);
        const [votesTx, balanceTx, delegateTx] = await Promise.all([
          client.get_votes({ account: address }),
          typeof client.balance === "function"
            ? client.balance({ account: address }).catch(() => null)
            : Promise.resolve(null),
          typeof client.get_delegate === "function"
            ? client.get_delegate({ account: address }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!active) return;
        setVotingPower(votesTx.result ?? BigInt(0));
        setUserBalance(balanceTx?.result !== undefined && balanceTx?.result !== null ? Number(balanceTx.result) : null);
        setUserDelegate(delegateTx?.result ?? null);
        setVotingPowerStatus("ready");
      } catch {
        if (!active) return;
        setVotingPower(null);
        setUserBalance(null);
        setUserDelegate(null);
        setVotingPowerStatus("unavailable");
      }
    })();

    return () => {
      active = false;
    };
  }, [address, nftContractId]);

  // Transaction lifecycle management
  const {
    state: txLifecycle,
    execute: executeVote,
    reset: resetLifecycle,
    isInFlight: isVoteInFlight,
  } = useTransactionLifecycle({
      onConfirmed: async () => {
        // Refresh totals, quorum, state and has_voted as soon as the vote is
        // confirmed. A failure keeps the last good totals and shows a retry
        // notice in the Votes section.
        if (!(await refreshNow())) {
          setStatus(
            "Your vote was confirmed, but proposal data could not be refreshed. Use Retry in the Votes section.",
          );
        }
        await loadVotingPower();
      },
    });

  async function handleVote(voteType: VoteType) {
    const proposalId = parseProposalId(proposalIdHex);
    if (!proposalId) return;
    if (!address) {
      setStatus("Connect your wallet first.");
      return;
    }

    setStatus(null);
    resetLifecycle();

    await executeVote(voteType, reason, async () => {
      const client = createGovernorClient({
        publicKey: address,
        signTransaction,
        contractId: governorContractId,
      });
      const tx = await client.cast_vote({
        proposal_id: proposalId,
        vote_type: voteType,
        reason,
        voter: address,
      });
      // signAndSend handles wallet approval, network submission, and ledger confirmation
      const sentTx = await tx.signAndSend();
      // The SDK can return a SentTransaction with FAILED status without throwing.
      // Submission alone must never produce a successful vote receipt.
      if (sentTx?.getTransactionResponse?.status !== "SUCCESS") {
        throw new Error("Vote could not be confirmed successfully. Check the transaction status before retrying.");
      }
      const hash = sentTx.sendTransactionResponse?.hash ?? null;
      setVoteReceipt({
        proposalIdHex,
        voteType,
        communityName,
        transactionHash: hash,
        governor: governorContractId,
        voter: address,
      });
      emitAnalytics("first_vote", { outcome: "confirmed" }, { onceKey: "browser-session" });
      return { hash };
    });
  }

  const isInvalid = !isValidId;
  const isUnavailable = !isInvalid && loadErrorId === proposalIdHex;
  const isReady = !isInvalid && !isUnavailable && result?.id === proposalIdHex;
  const isLoading = !isInvalid && !isUnavailable && !isReady;

  // Disable voting buttons while a transaction is in progress
  const isVotingDisabled = !address || isVoteInFlight;
  const pendingVote = isVotingDisabled
    ? (txLifecycle.voteType as VoteType | null)
    : null;

  if (isInvalid) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold text-slate-100">
          Invalid proposal ID
        </h1>
        <LiveStatus tone="error" className="mt-2 break-all text-slate-400">
          <code className="font-mono">{proposalIdHex}</code> is not a valid
          32-byte proposal identifier.
        </LiveStatus>
        <AppLinkButton href={backHref} tone="primary" className="mt-4">
          Back to proposals
        </AppLinkButton>
      </div>
    );
  }

  if (isUnavailable) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold text-slate-100">
          Proposal unavailable
        </h1>
        <LiveStatus tone="error" className="mt-2 break-all text-slate-400">
          We couldn&apos;t load proposal{" "}
          <code className="font-mono">{proposalIdHex}</code>. It may not exist,
          or the network may be temporarily unavailable.
        </LiveStatus>
        <AppLinkButton href={backHref} tone="primary" className="mt-4">
          Back to proposals
        </AppLinkButton>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <LiveStatus className="sr-only">Loading proposal…</LiveStatus>
        <h1 className="text-2xl font-bold text-slate-100">Proposal</h1>
        <div className="mt-2 flex items-center gap-2">
          <p
            className="truncate font-mono text-sm text-slate-400"
            title={proposalIdHex}
          >
            {truncateMiddle(proposalIdHex)}
          </p>
        </div>
        <dl className="mt-6 grid gap-3 rounded-xl border border-slate-800 bg-[#151b2b] p-5 text-sm sm:grid-cols-2">
          <SkeletonStat label="State" valueWidth="w-24" />
          <SkeletonStat label="You voted" valueWidth="w-16" />
        </dl>
      </div>
    );
  }

  const proposal = result!;

  async function copyProposalUrl(url: string) {
    setShareStatus("");
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("Proposal link copied.");
    } catch {
      setShareStatus("Could not copy proposal link.");
    }
  }

  async function shareProposalUrl() {
    if (!community) {
      setShareStatus("Proposal link unavailable without community context.");
      return;
    }
    setShareStatus("");
    const canonicalUrl = `${window.location.origin}/communities/${community.record.id}/proposals/${proposalIdHex}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Proposal on ${communityName ?? "Stolla"}`,
          text: "View this proposal on Stolla.",
          url: canonicalUrl,
        });
        setShareStatus("Proposal page shared.");
      } catch {
        setShareStatus("Could not share the proposal page.");
      }
      return;
    }
    await copyProposalUrl(canonicalUrl);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {community && (
        <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate-400">
          <Link
            href={`/communities/${community.record.id}`}
            className="hover:text-indigo-300"
          >
            {communityName}
          </Link>
          <span aria-hidden="true"> / </span>
          <Link href={backHref} className="hover:text-indigo-300">
            Proposals
          </Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{truncateMiddle(proposalIdHex)}</span>
        </nav>
      )}
      <h1 className="text-2xl font-bold text-slate-100">Proposal</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <p
          className="truncate font-mono text-sm text-slate-400"
          title={proposalIdHex}
        >
          {truncateMiddle(proposalIdHex)}
        </p>
        <button
          type="button"
          onClick={() => navigator.clipboard.writeText(proposalIdHex)}
          className="shrink-0 rounded px-2 py-0.5 text-xs text-slate-500 transition hover:bg-slate-800 hover:text-slate-300"
          title="Copy proposal ID"
          aria-label={`Copy proposal ID ${proposalIdHex}`}
        >
          Copy
        </button>
        {community ? (
          <AppButton
            type="button"
            tone="secondary"
            size="sm"
            onClick={() => void shareProposalUrl()}
            aria-label="Share proposal page link"
          >
            Share link
          </AppButton>
        ) : null}
      </div>
      <LiveStatus className="mt-2 text-sm text-slate-400">
        {shareStatus}
      </LiveStatus>

      <dl className="mt-6 grid gap-3 rounded-xl border border-slate-800 bg-[#151b2b] p-5 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">State</dt>
          <dd className="font-medium text-slate-100">{proposal.state}</dd>
        </div>
        <div>
          <dt className="text-slate-500">You voted</dt>
          <dd>
            {proposal.hasVoted === null ? "—" : proposal.hasVoted ? "Yes" : "No"}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Your voting power</dt>
          <dd className="mt-0.5">
            {votingPowerStatus === "disconnected" && (
              <span className="text-slate-400">
                Connect your wallet to view voting power.
              </span>
            )}
            {votingPowerStatus === "loading" && (
              <Skeleton variant="shimmer" className="mt-0.5 h-5 w-24" />
            )}
            {votingPowerStatus === "unavailable" && (
              <span className="text-amber-300">Unavailable</span>
            )}
            {votingPowerStatus === "ready" && votingPower !== null && (
              <div>
                <span className="font-mono text-slate-100">
                  {votingPower.toString()}
                </span>
                {votingPower === BigInt(0) && (
                  <div className="mt-2 space-y-2">
                    <SelfDelegateCallout
                      balance={userBalance}
                      votes={votingPower}
                      nftContractId={nftContractId}
                      onDelegationSuccess={() => void loadVotingPower()}
                    />
                    {(!userBalance || userBalance <= 0) && (
                      <p className="mt-1 text-xs text-slate-500">
                        Delegate your membership NFT on the Community page to gain
                        voting power.
                      </p>
                    )}
                  </div>
                )}
                {address && userBalance !== null && (
                  <div className="mt-3">
                    <VotingPowerCompositionDisplay
                      account={address}
                      balance={userBalance}
                      totalVotes={votingPower}
                      delegate={userDelegate}
                    />
                  </div>
                )}
              </div>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Voting start ledger (snapshot)</dt>
          <dd className="font-mono text-slate-200">
            {snapshotStatus === "loading"
              ? "…"
              : snapshotStatus === "ready" && snapshotLedger !== null
                ? String(snapshotLedger)
                : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Voting end ledger (deadline)</dt>
          <dd className="font-mono text-slate-200">
            {deadlineStatus === "loading"
              ? "…"
              : deadlineStatus === "ready" && deadlineLedger !== null
                ? String(deadlineLedger)
                : "Unavailable"}
          </dd>
          {deadlineStatus === "ready" && deadlineEstimate && (
            <p className="mt-1 text-xs text-slate-400" title={LEDGER_TIME_ASSUMPTION_NOTE}>
              {deadlineEstimate}. Estimate assumes ~5s per ledger; the deadline ledger is authoritative.
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Proposer</dt>
          <dd className="mt-1">
            {proposer ? (
              <span className="inline-flex items-center gap-2">
                <span
                  className="font-mono text-sm text-slate-200"
                  title={proposer}
                >
                  {shortenAddress(proposer)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(proposer);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    } catch {
                      // Clipboard API unavailable
                    }
                  }}
                  aria-label={`Copy full proposer address ${proposer}`}
                  className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs text-slate-400 transition hover:border-slate-600 hover:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </span>
            ) : (
              <span className="text-slate-600">Unknown</span>
            )}
          </dd>
        </div>
      </dl>
      <div aria-live="polite" className="sr-only">
        {copied ? "Proposer address copied to clipboard" : null}
      </div>

      {partialHistory && (
        <PartialHistoryNotice
          state={partialHistory}
          onRetry={() => void refreshDiscovery()}
        />
      )}

      <section className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5">
        {proposalDescription ? (
          <>
            <SupersedeNotice
              graph={supersedeGraph}
              proposalId={proposalIdHex}
              hrefFor={(id) =>
                community
                  ? `/communities/${community.record.id}/proposals/${id}`
                  : `/proposals/${id}`
              }
              historyIncomplete={partialHistory !== null}
            />
            <ProposalMetadataDisplay description={proposalDescription} />
          </>
        ) : (
          <div>
            <h2 className="font-semibold text-slate-100">Description</h2>
            <p className="mt-2 text-sm text-slate-500">
              Description unavailable from public event history.
            </p>
          </div>
        )}
      </section>


      <section className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5">
        <h2 className="font-semibold text-slate-100">Votes</h2>
        {lastUpdatedAt && (
          <p className="mt-1 text-xs text-slate-500">
            Last updated{" "}
            <time dateTime={lastUpdatedAt.toISOString()}>
              {lastUpdatedAt.toLocaleTimeString()}
            </time>
            {proposal.state === "Active"
              ? ". Updates automatically while this tab is open."
              : ""}
          </p>
        )}
        <div className={refreshFailed ? "mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-800/70 bg-[#0b0f19] p-2 text-sm text-amber-300" : undefined}>
          <LiveStatus className={refreshFailed ? "flex-1" : undefined}>
            {refreshFailed
              ? "Could not refresh vote totals. Showing the last known totals."
              : ""}
          </LiveStatus>
          {refreshFailed && (
            <AppButton
              type="button"
              tone="secondary"
              size="sm"
              onClick={() => void refreshNow()}
            >
              Retry
            </AppButton>
          )}
        </div>
        {totals ? (
          <div className="mt-3 space-y-3">
            <div className="flex h-6 w-full overflow-hidden rounded-lg bg-slate-800">
              {totals.total > BigInt(0) ? (
                <>
                  <div
                    className="flex items-center justify-center bg-emerald-600 text-xs font-medium text-white transition-all duration-500"
                    style={{ width: `${pct(totals.for, totals.total)}%` }}
                  >
                    {pct(totals.for, totals.total) > 8 &&
                      `For ${pct(totals.for, totals.total)}%`}
                  </div>
                  <div
                    className="flex items-center justify-center bg-rose-600 text-xs font-medium text-white transition-all duration-500"
                    style={{ width: `${pct(totals.against, totals.total)}%` }}
                  >
                    {pct(totals.against, totals.total) > 8 &&
                      `Against ${pct(totals.against, totals.total)}%`}
                  </div>
                  <div
                    className="flex items-center justify-center bg-slate-600 text-xs font-medium text-white transition-all duration-500"
                    style={{ width: `${pct(totals.abstain, totals.total)}%` }}
                  >
                    {pct(totals.abstain, totals.total) > 8 &&
                      `Abstain ${pct(totals.abstain, totals.total)}%`}
                  </div>
                </>
              ) : (
                <div className="flex w-full items-center justify-center text-xs text-slate-500">
                  No votes yet
                </div>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div className="rounded-lg bg-[#0b0f19] p-2">
                <dt className="text-slate-500">For</dt>
                <dd className="font-mono font-semibold text-emerald-400">
                  {fmt(totals.for)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#0b0f19] p-2">
                <dt className="text-slate-500">Against</dt>
                <dd className="font-mono font-semibold text-rose-400">
                  {fmt(totals.against)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#0b0f19] p-2">
                <dt className="text-slate-500">Abstain</dt>
                <dd className="font-mono font-semibold text-slate-400">
                  {fmt(totals.abstain)}
                </dd>
              </div>
              <div className="rounded-lg bg-[#0b0f19] p-2">
                <dt className="text-slate-500">Total</dt>
                <dd className="font-mono font-semibold text-slate-100">
                  {fmt(totals.total)}
                </dd>
              </div>
            </dl>
            {totalsIncomplete && (
              <p className="text-xs text-amber-500">
                Event history may be incomplete — totals shown are a lower
                bound.
              </p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">
            Vote totals unavailable{totalsError ? `: ${totalsError}` : ""}
          </p>
        )}
        <QuorumProgress totals={totals} quorum={quorum} incomplete={totalsIncomplete} />
      </section>


      <ProposalOutcomeSummary
        state={proposal.state}
        totals={totals}
        quorum={quorum}
        incomplete={totalsIncomplete}
        canonicalPath={proposalCanonicalPath(
          proposalIdHex,
          community?.record.id,
        )}
      />
      <section className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5">
        <h2 className="font-semibold text-slate-100">Cast vote</h2>
        <label
          htmlFor="vote-reason"
          className="mt-3 block text-sm text-slate-400"
        >
          Vote reason <span className="text-slate-500">(optional)</span>
        </label>
        <input
          id="vote-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={isVotingDisabled}
          aria-describedby="vote-reason-help"
          className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 disabled:opacity-50"
          placeholder="Reason (optional)"
        />
        <p id="vote-reason-help" className="mt-1 text-xs text-slate-500">
          This reason is recorded with your vote.
        </p>
        <div className="mt-3">
          <VoteActions
            disabled={isVotingDisabled}
            pendingVote={pendingVote}
            onVote={handleVote}
          />
          {!address && (
            <p className="mt-2 text-xs text-slate-400">
              Connect your wallet to enable voting.
            </p>
          )}
        </div>
      </section>

      {/* Transaction lifecycle display */}
      <TransactionLifecycleDisplay
        stage={txLifecycle.stage}
        voteType={txLifecycle.voteType}
        reason={txLifecycle.reason}
        error={txLifecycle.error}
        errorDetail={txLifecycle.errorDetail}
        showErrorDetail={txLifecycle.showErrorDetail}
        isTerminal={txLifecycle.isTerminal}
      />

      {txLifecycle.stage === "confirmed" &&
        voteReceipt?.proposalIdHex === proposalIdHex &&
        voteReceipt.governor === governorContractId &&
        voteReceipt.voter === address && (
          <VoteReceipt {...voteReceipt} />
        )}

      {status && (
        <LiveStatus
          tone="error"
          className="mt-4 rounded-lg border border-rose-800/70 bg-[#151b2b] p-3 text-sm text-rose-200"
        >
          {status}
        </LiveStatus>
      )}
    </div>
  );
}
