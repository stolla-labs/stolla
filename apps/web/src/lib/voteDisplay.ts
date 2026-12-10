import type { VoteTotals } from "./proposal-events/votes";

/** Format a bigint as a locale string for display */
export function fmt(n: bigint): string {
  return n.toLocaleString();
}

/** Percentage as an integer 0–100, clamping safely */
export function pct(part: bigint, whole: bigint): number {
  if (whole <= BigInt(0)) return 0;
  const raw = Number((part * BigInt(100)) / whole);
  return Math.min(100, Math.max(0, raw));
}


/** Governor quorum counts For + Abstain, excluding Against (see contract tests). */
export function quorumProgress(
  totals: VoteTotals | null | undefined,
  quorum: bigint | null | undefined,
) {
  if (!totals || quorum === null || quorum === undefined || quorum <= BigInt(0)) {
    return { state: "unavailable" as const, percent: null, participating: null, remaining: null };
  }
  const participating = totals.for + totals.abstain;
  const met = participating >= quorum;
  return {
    state: met ? "met" as const : "pending" as const,
    percent: pct(participating, quorum),
    participating,
    remaining: met ? BigInt(0) : quorum - participating,
  };
}

export type VoteAlignmentState =
  | "hidden"
  | "aligned"
  | "divergent"
  | "tied"
  | "abstained"
  | "abstain-only";

export type VoteAlignmentResult = {
  state: VoteAlignmentState;
  majority: "for" | "against" | "tie" | "none";
  label: string;
  description: string;
  abstainDominant: boolean;
};

const VOTE_CHOICE_NAMES: Record<number, string> = {
  0: "Against",
  1: "For",
  2: "Abstain",
};

/**
 * Compares the voter's ballot (0 = Against, 1 = For, 2 = Abstain) against the
 * current For/Against majority using neutral, non-judgmental copy.
 */
export function voteAlignment(
  totals: VoteTotals | null | undefined,
  userVote: number | null | undefined,
): VoteAlignmentResult {
  if (
    !totals ||
    totals.total <= BigInt(0) ||
    userVote === null ||
    userVote === undefined ||
    !(userVote in VOTE_CHOICE_NAMES)
  ) {
    return {
      state: "hidden",
      majority: "none",
      label: "",
      description: "",
      abstainDominant: false,
    };
  }

  const decisiveTotal = totals.for + totals.against;
  const abstainDominant =
    totals.abstain > totals.for && totals.abstain > totals.against;

  if (decisiveTotal <= BigInt(0)) {
    return {
      state: "abstain-only",
      majority: "none",
      label: "No For/Against majority yet",
      description:
        "Only Abstain votes have been counted so far, so For and Against do not have a lead yet.",
      abstainDominant: true,
    };
  }

  if (totals.for === totals.against) {
    return {
      state: "tied",
      majority: "tie",
      label: "For and Against are tied",
      description:
        userVote === 2
          ? "You voted Abstain while For and Against are tied in current voting power."
          : `You voted ${VOTE_CHOICE_NAMES[userVote]}, and For and Against are currently tied in voting power.`,
      abstainDominant,
    };
  }

  const majority = totals.for > totals.against ? "for" : "against";
  const majorityLabel = majority === "for" ? "For" : "Against";
  const abstainNote = abstainDominant
    ? " Abstain currently represents the largest share of total votes cast."
    : "";

  if (userVote === 2) {
    return {
      state: "abstained",
      majority,
      label: `You abstained (${majorityLabel} leads)`,
      description: `You voted Abstain. ${majorityLabel} currently leads the For/Against tally.${abstainNote}`,
      abstainDominant,
    };
  }

  const aligned =
    (userVote === 1 && majority === "for") ||
    (userVote === 0 && majority === "against");

  if (aligned) {
    return {
      state: "aligned",
      majority,
      label: "With current majority",
      description: `Your ${VOTE_CHOICE_NAMES[userVote]} vote is aligned with the current ${majorityLabel} majority.${abstainNote}`,
      abstainDominant,
    };
  }

  return {
    state: "divergent",
    majority,
    label: "Different from current majority",
    description: `Your ${VOTE_CHOICE_NAMES[userVote]} vote differs from the current ${majorityLabel} majority.${abstainNote}`,
    abstainDominant,
  };
}
