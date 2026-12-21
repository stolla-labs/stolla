/**
 * Owner-only creator analytics (issue #485).
 *
 * Metrics are aggregated in the browser from the membership roster, NFT
 * transfer history, Governor proposal events, and `vote_cast` events. Limits
 * for this v1 path are documented in `docs/creator-membership-analytics.md`.
 */

import { escapeCsvField } from "@/lib/proposal-export";
import { ProposalState } from "@/lib/proposalState";
import { STELLAR_LEDGER_CLOSE_SECONDS } from "@/lib/community/governanceDisplay";
import { canEditCommunitySettings } from "@/lib/community/settings";

export type AnalyticsRange = "7d" | "30d" | "all";

export type MembershipEvent = {
  ledger: number;
  tokenId: number;
  /** Null when the token is minted (no previous owner). */
  from: string | null;
  /** Null when the token is burned. */
  to: string | null;
};

export type AnalyticsVote = {
  proposalId: string;
  voter: string;
  ledger: number;
};

export type AnalyticsProposal = {
  id: string;
  createdLedger: number;
  voteSnapshot: number;
  voteEnd: number;
  state: number;
};

export type MembersOverTimePoint = {
  ledger: number;
  members: number;
};

export type CreatorAnalyticsInput = {
  latestLedger: number;
  rosterAddresses: readonly string[];
  rosterHasMore: boolean;
  totalSupply: number;
  membershipEvents: readonly MembershipEvent[];
  votes: readonly AnalyticsVote[];
  proposals: readonly AnalyticsProposal[];
  historyPartial: boolean;
  extraCaveats?: readonly string[];
  computedAt: string;
};

export type CreatorAnalyticsSnapshot = {
  range: AnalyticsRange;
  rangeStartLedger: number | null;
  membersOverTime: MembersOverTimePoint[];
  currentMembers: number;
  eligible: number;
  activeVoters: number;
  turnoutPercent: number;
  passedProposalCount: number;
  closedProposalCount: number;
  proposalPassRatePercent: number;
  medianTimeToFirstVoteLedgers: number | null;
  freshnessLabel: string;
  caveats: string[];
  empty: boolean;
  computedAt: string;
  latestLedger: number;
};

export const ANALYTICS_RANGES: readonly AnalyticsRange[] = ["7d", "30d", "all"];

export const LEDGERS_PER_DAY = Math.round(86_400 / STELLAR_LEDGER_CLOSE_SECONDS);

const PASSED_STATES = new Set<number>([
  ProposalState.Succeeded,
  ProposalState.Queued,
  ProposalState.Executed,
]);

const FAILED_STATES = new Set<number>([ProposalState.Defeated, ProposalState.Expired]);

/** Same owner check used by community settings. */
export function canViewCreatorAnalytics(
  viewer: string | null | undefined,
  owner: string | null | undefined,
): boolean {
  return canEditCommunitySettings(viewer, owner);
}

export function rangeStartLedger(
  range: AnalyticsRange,
  latestLedger: number,
): number | null {
  if (range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  return Math.max(1, latestLedger - days * LEDGERS_PER_DAY);
}

export function inRange(ledger: number, start: number | null): boolean {
  return start === null || ledger >= start;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function uniqueCount(values: Iterable<string>): number {
  return new Set(values).size;
}

function turnoutPercent(activeVoters: number, eligible: number): number {
  if (eligible <= 0) return 0;
  return Math.round((activeVoters / eligible) * 1000) / 10;
}

function passRatePercent(passed: number, closed: number): number {
  if (closed <= 0) return 0;
  return Math.round((passed / closed) * 1000) / 10;
}

function applyMembershipEvent(
  holders: Map<number, string>,
  event: MembershipEvent,
): void {
  if (event.to) holders.set(event.tokenId, event.to);
  else holders.delete(event.tokenId);
}

function pushMembersPoint(
  points: MembersOverTimePoint[],
  ledger: number,
  members: number,
): void {
  const last = points[points.length - 1];
  if (last && last.ledger === ledger) {
    last.members = members;
    return;
  }
  points.push({ ledger, members });
}

/**
 * Replay mint/transfer/burn events into a unique-holder series.
 * When the event log is empty, fall back to a single snapshot of the roster.
 */
export function membersOverTimeSeries(
  events: readonly MembershipEvent[],
  rangeStart: number | null,
  latestLedger: number,
  rosterMemberCount: number,
): { points: MembersOverTimePoint[]; usedRosterFallback: boolean } {
  if (events.length === 0) {
    const ledger = rangeStart ?? latestLedger;
    return {
      points: [{ ledger, members: rosterMemberCount }],
      usedRosterFallback: rosterMemberCount > 0,
    };
  }

  const sorted = [...events].sort(
    (a, b) => a.ledger - b.ledger || a.tokenId - b.tokenId,
  );
  const holders = new Map<number, string>();
  const points: MembersOverTimePoint[] = [];
  const uniqueHolders = () => uniqueCount(holders.values());

  let index = 0;
  if (rangeStart !== null) {
    while (index < sorted.length && sorted[index]!.ledger < rangeStart) {
      applyMembershipEvent(holders, sorted[index]!);
      index += 1;
    }
    pushMembersPoint(points, rangeStart, uniqueHolders());
  }

  for (; index < sorted.length; index += 1) {
    const event = sorted[index]!;
    applyMembershipEvent(holders, event);
    pushMembersPoint(points, event.ledger, uniqueHolders());
  }

  pushMembersPoint(points, latestLedger, uniqueHolders());
  return { points, usedRosterFallback: false };
}

export function aggregateCreatorAnalytics(
  input: CreatorAnalyticsInput,
  range: AnalyticsRange,
): CreatorAnalyticsSnapshot {
  const start = rangeStartLedger(range, input.latestLedger);
  const rosterAddresses = [...new Set(input.rosterAddresses)];
  const eligible = rosterAddresses.length;

  const series = membersOverTimeSeries(
    input.membershipEvents,
    start,
    input.latestLedger,
    eligible,
  );

  const currentMembers =
    series.points[series.points.length - 1]?.members ?? eligible;

  const rangeVotes = input.votes.filter((vote) => inRange(vote.ledger, start));
  const activeVoters = uniqueCount(rangeVotes.map((vote) => vote.voter));

  const rangeProposals = input.proposals.filter(
    (proposal) => inRange(proposal.voteEnd, start) || inRange(proposal.createdLedger, start),
  );

  let passedProposalCount = 0;
  let closedProposalCount = 0;
  for (const proposal of rangeProposals) {
    if (PASSED_STATES.has(proposal.state)) {
      passedProposalCount += 1;
      closedProposalCount += 1;
    } else if (FAILED_STATES.has(proposal.state)) {
      closedProposalCount += 1;
    }
  }

  const firstVoteByProposal = new Map<string, number>();
  for (const vote of input.votes) {
    const previous = firstVoteByProposal.get(vote.proposalId);
    if (previous === undefined || vote.ledger < previous) {
      firstVoteByProposal.set(vote.proposalId, vote.ledger);
    }
  }

  const delays: number[] = [];
  for (const proposal of rangeProposals) {
    const firstVote = firstVoteByProposal.get(proposal.id);
    if (firstVote === undefined) continue;
    delays.push(Math.max(0, firstVote - proposal.voteSnapshot));
  }

  const caveats: string[] = [];
  caveats.push(
    `Date windows assume ~${STELLAR_LEDGER_CLOSE_SECONDS}s per ledger; ledger numbers stay authoritative.`,
  );
  caveats.push(
    "Eligible voters are the current unique roster holders, not a historical snapshot at each proposal.",
  );
  if (input.rosterHasMore) {
    caveats.push(
      "The membership roster query is capped, so member counts and eligibility may be incomplete.",
    );
  }
  if (input.historyPartial) {
    caveats.push(
      "Proposal or vote history is partial because RPC retention or pagination did not return the full log.",
    );
  }
  if (series.usedRosterFallback) {
    caveats.push(
      "Membership mint/transfer history was unavailable; members over time shows the current roster snapshot only.",
    );
  }
  if (input.extraCaveats) {
    caveats.push(...input.extraCaveats);
  }

  const empty =
    eligible === 0 &&
    input.totalSupply === 0 &&
    input.votes.length === 0 &&
    input.proposals.length === 0;

  return {
    range,
    rangeStartLedger: start,
    membersOverTime: series.points,
    currentMembers,
    eligible,
    activeVoters,
    turnoutPercent: turnoutPercent(activeVoters, eligible),
    passedProposalCount,
    closedProposalCount,
    proposalPassRatePercent: passRatePercent(passedProposalCount, closedProposalCount),
    medianTimeToFirstVoteLedgers: median(delays),
    freshnessLabel: `Computed at ledger ${input.latestLedger} (${input.computedAt}).`,
    caveats,
    empty,
    computedAt: input.computedAt,
    latestLedger: input.latestLedger,
  };
}

export function serializeCreatorAnalyticsCsv(
  input: CreatorAnalyticsInput,
  snapshot: CreatorAnalyticsSnapshot,
): string {
  const header = [
    "recordType",
    "range",
    "ledger",
    "members",
    "proposalId",
    "voter",
    "state",
    "voteSnapshot",
    "voteEnd",
    "firstVoteLedger",
    "timeToFirstVoteLedgers",
    "eligible",
    "activeVoters",
    "turnoutPercent",
  ];
  const start = snapshot.rangeStartLedger;
  const firstVoteByProposal = new Map<string, number>();
  for (const vote of input.votes) {
    const previous = firstVoteByProposal.get(vote.proposalId);
    if (previous === undefined || vote.ledger < previous) {
      firstVoteByProposal.set(vote.proposalId, vote.ledger);
    }
  }

  const rows: string[][] = [];
  for (const point of snapshot.membersOverTime) {
    rows.push([
      "members",
      snapshot.range,
      String(point.ledger),
      String(point.members),
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  }
  for (const vote of input.votes.filter((item) => inRange(item.ledger, start))) {
    rows.push([
      "vote",
      snapshot.range,
      String(vote.ledger),
      "",
      vote.proposalId,
      vote.voter,
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  }
  for (const proposal of input.proposals.filter(
    (item) => inRange(item.voteEnd, start) || inRange(item.createdLedger, start),
  )) {
    const firstVote = firstVoteByProposal.get(proposal.id);
    rows.push([
      "proposal",
      snapshot.range,
      String(proposal.createdLedger),
      "",
      proposal.id,
      "",
      String(proposal.state),
      String(proposal.voteSnapshot),
      String(proposal.voteEnd),
      firstVote === undefined ? "" : String(firstVote),
      firstVote === undefined ? "" : String(Math.max(0, firstVote - proposal.voteSnapshot)),
      "",
      "",
      "",
    ]);
  }
  rows.push([
    "summary",
    snapshot.range,
    String(snapshot.latestLedger),
    String(snapshot.currentMembers),
    "",
    "",
    "",
    "",
    "",
    "",
    snapshot.medianTimeToFirstVoteLedgers === null
      ? ""
      : String(snapshot.medianTimeToFirstVoteLedgers),
    String(snapshot.eligible),
    String(snapshot.activeVoters),
    String(snapshot.turnoutPercent),
  ]);

  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvField).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function emptyCreatorAnalyticsInput(
  latestLedger: number,
  computedAt: string,
  extraCaveats: readonly string[] = [],
): CreatorAnalyticsInput {
  return {
    latestLedger,
    rosterAddresses: [],
    rosterHasMore: false,
    totalSupply: 0,
    membershipEvents: [],
    votes: [],
    proposals: [],
    historyPartial: false,
    extraCaveats,
    computedAt,
  };
}
