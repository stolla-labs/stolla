import { useId, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { LiveStatus } from "@/components/ui/LiveStatus";
import type { VoteTotals } from "@/lib/proposal-events/votes";
import { fmt, quorumProgress } from "@/lib/voteDisplay";

/** Proposal states that are final for the purposes of an outcome summary. */
export const TERMINAL_OUTCOME_STATES = [
  "Succeeded",
  "Defeated",
  "Executed",
  "Canceled",
] as const;

export type TerminalOutcomeState = (typeof TERMINAL_OUTCOME_STATES)[number];

export function isTerminalOutcomeState(
  state: string,
): state is TerminalOutcomeState {
  return (TERMINAL_OUTCOME_STATES as readonly string[]).includes(state);
}

const OUTCOME_DESCRIPTIONS: Record<TerminalOutcomeState, string> = {
  Succeeded: "Voting ended and the proposal passed.",
  Defeated: "Voting ended and the proposal did not pass.",
  Executed: "The proposal passed and its actions have been executed.",
  Canceled: "The proposal was canceled before it could be executed.",
};

/** Canonical proposal page path; community-scoped when a community is known. */
export function proposalCanonicalPath(
  proposalId: string,
  communityId?: string | null,
): string {
  return communityId
    ? `/communities/${communityId}/proposals/${proposalId}`
    : `/proposals/${proposalId}`;
}

export type ProposalOutcomeSummaryProps = {
  state: string;
  totals: VoteTotals | null;
  quorum: bigint | null;
  /** Event history may only provide a lower bound on totals. */
  incomplete?: boolean;
  /** Path (not origin) of the canonical proposal page. */
  canonicalPath: string;
};

/**
 * Compact, guest-readable result card for proposals in a terminal state.
 * Renders nothing for Pending, Active, Queued or Expired proposals.
 */
export function ProposalOutcomeSummary({
  state,
  totals,
  quorum,
  incomplete = false,
  canonicalPath,
}: ProposalOutcomeSummaryProps) {
  const headingId = useId();
  const [copyStatus, setCopyStatus] = useState("");

  if (!isTerminalOutcomeState(state)) return null;

  const progress = quorumProgress(totals, quorum);
  const lowerBound = incomplete ? "At least " : "";
  const quorumText =
    progress.state === "unavailable"
      ? "Quorum result unavailable."
      : progress.state === "met"
        ? `Quorum reached: ${lowerBound}${fmt(progress.participating)} of ${fmt(quorum!)} votes.`
        : incomplete
          ? `Quorum not verified: ${lowerBound}${fmt(progress.participating)} of ${fmt(quorum!)} votes counted.`
          : `Quorum not reached: ${fmt(progress.participating)} of ${fmt(quorum!)} votes.`;

  async function copyUrl() {
    setCopyStatus("");
    const url = `${window.location.origin}${canonicalPath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("Proposal link copied.");
    } catch {
      setCopyStatus("Could not copy proposal link.");
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      data-testid="proposal-outcome-summary"
      className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2 id={headingId} className="font-semibold text-slate-100">
        Outcome: {state}
      </h2>
      <p className="mt-1 text-sm text-slate-300">{OUTCOME_DESCRIPTIONS[state]}</p>
      {totals ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-lg bg-[#0b0f19] p-2">
            <dt className="text-slate-500">For</dt>
            <dd className="font-mono font-semibold text-emerald-400">{fmt(totals.for)}</dd>
          </div>
          <div className="rounded-lg bg-[#0b0f19] p-2">
            <dt className="text-slate-500">Against</dt>
            <dd className="font-mono font-semibold text-rose-400">{fmt(totals.against)}</dd>
          </div>
          <div className="rounded-lg bg-[#0b0f19] p-2">
            <dt className="text-slate-500">Abstain</dt>
            <dd className="font-mono font-semibold text-slate-400">{fmt(totals.abstain)}</dd>
          </div>
          <div className="rounded-lg bg-[#0b0f19] p-2">
            <dt className="text-slate-500">Total</dt>
            <dd className="font-mono font-semibold text-slate-100">{fmt(totals.total)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-slate-400">Vote totals unavailable.</p>
      )}
      {incomplete && totals ? (
        <p className="mt-2 text-xs text-amber-500">
          Event history may be incomplete — totals shown are a lower bound.
        </p>
      ) : null}
      <p className="mt-3 text-sm text-slate-300">{quorumText}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <AppButton
          type="button"
          tone="secondary"
          size="sm"
          onClick={() => void copyUrl()}
          aria-label="Copy proposal outcome link"
        >
          Copy link
        </AppButton>
        <LiveStatus className="text-sm text-slate-400">{copyStatus}</LiveStatus>
      </div>
    </section>
  );
}
