import { Buffer } from "buffer";
import { createReadOnlyGovernorClient } from "@/lib/contracts";
import { decodeProposalEvent } from "@/lib/proposal-events/decode";
import { getProposalEvents } from "@/lib/proposal-events/query";
import { ProposalState } from "@/lib/proposalState";
import { canEditCommunitySettings } from "./settings";
import { fetchMemberRoster } from "./roster";

export type AnalyticsWindowRange = "7d" | "30d" | "all";

export type AnalyticsDailyPoint = {
  date: string;
  proposalsCreated: number;
  votesCast: number;
};

export type CreatorAnalyticsSummary = {
  range: AnalyticsWindowRange;
  generatedAt: string;
  partialHistoryNote: string;
  memberCount: number;
  activeVoters: number;
  turnoutPercent: number;
  totalProposals: number;
  passedProposals: number;
  decidedProposals: number;
  passRatePercent: number;
  medianTimeToFirstVoteSeconds: number | null;
  series: AnalyticsDailyPoint[];
};

export type AnalyticsProposalSample = {
  proposalId: string;
  createdAt: string | null;
  state: ProposalState | null;
};

export type AnalyticsVoteSample = {
  proposalId: string;
  voter: string;
  castAt: string | null;
};

const WINDOW_DAYS: Record<Exclude<AnalyticsWindowRange, "all">, number> = {
  "7d": 7,
  "30d": 30,
};

const PASSED_STATES = new Set<ProposalState>([
  ProposalState.Succeeded,
  ProposalState.Queued,
  ProposalState.Executed,
]);

const DECIDED_STATES = new Set<ProposalState>([
  ProposalState.Succeeded,
  ProposalState.Queued,
  ProposalState.Executed,
  ProposalState.Defeated,
  ProposalState.Canceled,
  ProposalState.Expired,
]);

function inRange(isoDate: string | null, range: AnalyticsWindowRange, nowMs: number): boolean {
  if (range === "all") return true;
  if (!isoDate) return false;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return false;
  const cutoff = nowMs - WINDOW_DAYS[range] * 86_400_000;
  return ts >= cutoff;
}

/**
 * Computes client-side creator analytics from roster, proposals, and votes.
 * Limited to retained Soroban RPC event history and roster scan size (50 tokens max by default).
 */
export function computeCreatorAnalytics(input: {
  memberCount: number;
  proposals: readonly AnalyticsProposalSample[];
  votes: readonly AnalyticsVoteSample[];
  range: AnalyticsWindowRange;
  nowMs?: number;
}): CreatorAnalyticsSummary {
  const nowMs = input.nowMs ?? Date.now();
  const scopedProposals = input.proposals.filter((p) =>
    inRange(p.createdAt, input.range, nowMs),
  );
  const scopedVotes = input.votes.filter((v) =>
    inRange(v.castAt, input.range, nowMs),
  );

  const uniqueVoters = new Set(scopedVotes.map((v) => v.voter));
  const activeVoters = uniqueVoters.size;
  const turnoutPercent =
    input.memberCount > 0
      ? Math.min(100, Math.round((activeVoters / input.memberCount) * 100))
      : 0;

  let passedProposals = 0;
  let decidedProposals = 0;
  for (const proposal of scopedProposals) {
    if (proposal.state !== null && DECIDED_STATES.has(proposal.state)) {
      decidedProposals += 1;
      if (PASSED_STATES.has(proposal.state)) {
        passedProposals += 1;
      }
    }
  }
  const passRatePercent =
    decidedProposals > 0
      ? Math.round((passedProposals / decidedProposals) * 100)
      : 0;

  const proposalCreatedMap = new Map<string, number>();
  for (const p of scopedProposals) {
    if (!p.createdAt) continue;
    const ms = Date.parse(p.createdAt);
    if (!Number.isNaN(ms)) proposalCreatedMap.set(p.proposalId, ms);
  }

  const firstVoteByProposal = new Map<string, number>();
  for (const vote of scopedVotes) {
    if (!vote.castAt) continue;
    const voteMs = Date.parse(vote.castAt);
    if (Number.isNaN(voteMs)) continue;
    const existing = firstVoteByProposal.get(vote.proposalId);
    if (existing === undefined || voteMs < existing) {
      firstVoteByProposal.set(vote.proposalId, voteMs);
    }
  }

  const deltasSeconds: number[] = [];
  for (const [pid, firstVoteMs] of firstVoteByProposal.entries()) {
    const createdMs = proposalCreatedMap.get(pid);
    if (createdMs !== undefined && firstVoteMs >= createdMs) {
      deltasSeconds.push(Math.round((firstVoteMs - createdMs) / 1000));
    }
  }
  deltasSeconds.sort((a, b) => a - b);

  let medianTimeToFirstVoteSeconds: number | null = null;
  if (deltasSeconds.length > 0) {
    const mid = Math.floor(deltasSeconds.length / 2);
    medianTimeToFirstVoteSeconds =
      deltasSeconds.length % 2 === 1
        ? deltasSeconds[mid]
        : Math.round((deltasSeconds[mid - 1] + deltasSeconds[mid]) / 2);
  }

  const seriesMap = new Map<string, AnalyticsDailyPoint>();
  const bump = (iso: string | null, kind: "proposal" | "vote") => {
    if (!iso) return;
    const day = iso.slice(0, 10);
    const current = seriesMap.get(day) ?? {
      date: day,
      proposalsCreated: 0,
      votesCast: 0,
    };
    if (kind === "proposal") current.proposalsCreated += 1;
    else current.votesCast += 1;
    seriesMap.set(day, current);
  };
  for (const p of scopedProposals) bump(p.createdAt, "proposal");
  for (const v of scopedVotes) bump(v.castAt, "vote");

  const series = Array.from(seriesMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  return {
    range: input.range,
    generatedAt: new Date(nowMs).toISOString(),
    partialHistoryNote:
      "Aggregated client-side from NFT member roster (up to 50 tokens) and retained Soroban RPC event history.",
    memberCount: input.memberCount,
    activeVoters,
    turnoutPercent,
    totalProposals: scopedProposals.length,
    passedProposals,
    decidedProposals,
    passRatePercent,
    medianTimeToFirstVoteSeconds,
    series,
  };
}

export async function fetchCommunityCreatorAnalyticsRaw({
  nftContractId,
  governorContractId,
}: {
  nftContractId: string;
  governorContractId: string;
}): Promise<{
  memberCount: number;
  proposals: AnalyticsProposalSample[];
  votes: AnalyticsVoteSample[];
}> {
  const roster = await fetchMemberRoster({ nftContractId });
  const proposalMap = new Map<string, AnalyticsProposalSample>();
  const votes: AnalyticsVoteSample[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 5; page++) {
    const eventPage = await getProposalEvents(governorContractId, cursor);
    for (const rawEvent of eventPage.events) {
      const decoded = decodeProposalEvent(rawEvent, {
        expectedContractId: governorContractId,
      });
      if (!decoded.ok) continue;
      if (decoded.event.kind === "proposal_created") {
        const pid = decoded.event.proposalId.toLowerCase();
        if (!proposalMap.has(pid)) {
          proposalMap.set(pid, {
            proposalId: pid,
            createdAt: rawEvent.ledgerClosedAt ?? null,
            state: null,
          });
        }
      } else if (decoded.event.kind === "vote_cast") {
        votes.push({
          proposalId: decoded.event.proposalId.toLowerCase(),
          voter: decoded.event.voter,
          castAt: rawEvent.ledgerClosedAt ?? null,
        });
      }
    }
    if (!eventPage.cursor || eventPage.events.length === 0) break;
    cursor = eventPage.cursor;
  }

  const governorClient = createReadOnlyGovernorClient(governorContractId);
  const proposals = await Promise.all(
    Array.from(proposalMap.values()).map(async (item) => {
      try {
        const tx = await governorClient.proposal_state({
          proposal_id: Buffer.from(item.proposalId, "hex"),
        });
        return { ...item, state: (tx.result as ProposalState) ?? null };
      } catch {
        return item;
      }
    }),
  );

  return {
    memberCount: roster.members.length,
    proposals,
    votes,
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function serializeCreatorAnalyticsCsv(report: CreatorAnalyticsSummary): string {
  const lines = [
    ["date", "proposals_created", "votes_cast"].join(","),
    ...report.series.map((point) =>
      [
        escapeCsvCell(point.date),
        escapeCsvCell(point.proposalsCreated),
        escapeCsvCell(point.votesCast),
      ].join(","),
    ),
  ];
  return lines.join("\n");
}

export function canViewCreatorAnalytics(
  viewerAddress: string | null | undefined,
  communityOwner: string | null | undefined,
): boolean {
  return canEditCommunitySettings(viewerAddress, communityOwner);
}
