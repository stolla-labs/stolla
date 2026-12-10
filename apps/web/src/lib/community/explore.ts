import { decodeProposalEvent } from "@/lib/proposal-events/decode";
import { getProposalEvents } from "@/lib/proposal-events/query";
import type { Community } from "./types";

export type CommunityActivityMetrics = {
  proposalCount: number;
  recentVoteCount: number;
  lastActivityAt: string | null;
};

export type ExploreCommunityEntry = {
  community: Community;
  metrics: CommunityActivityMetrics;
  activityScore: number;
};

/**
 * Computes a transparent activity score from indexed/RPC proposal and vote
 * counts so active governance communities surface first without paid slots.
 */
export function scoreCommunityActivity(metrics: CommunityActivityMetrics): number {
  return metrics.proposalCount * 3 + metrics.recentVoteCount;
}

export async function measureCommunityActivity(
  governorContractId: string,
): Promise<CommunityActivityMetrics> {
  if (!governorContractId) {
    return { proposalCount: 0, recentVoteCount: 0, lastActivityAt: null };
  }

  const page = await getProposalEvents(governorContractId);
  const proposalIds = new Set<string>();
  let recentVoteCount = 0;
  let lastActivityAt: string | null = null;

  for (const rawEvent of page.events) {
    const decoded = decodeProposalEvent(rawEvent, {
      expectedContractId: governorContractId,
    });
    if (!decoded.ok) continue;

    if (rawEvent.ledgerClosedAt) {
      if (!lastActivityAt || rawEvent.ledgerClosedAt > lastActivityAt) {
        lastActivityAt = rawEvent.ledgerClosedAt;
      }
    }

    if (decoded.event.kind === "proposal_created") {
      proposalIds.add(decoded.event.proposalId.toLowerCase());
    } else if (decoded.event.kind === "vote_cast") {
      recentVoteCount += 1;
    }
  }

  return {
    proposalCount: proposalIds.size,
    recentVoteCount,
    lastActivityAt,
  };
}

/**
 * Ranks public, non-archived communities by recent proposal + vote score,
 * splitting zero-activity communities into a secondary catalog list.
 */
export function rankExploreCommunities(
  communities: readonly Community[],
  metricsById: Record<string, CommunityActivityMetrics>,
): {
  active: ExploreCommunityEntry[];
  inactive: ExploreCommunityEntry[];
} {
  const entries: ExploreCommunityEntry[] = communities
    .filter((community) => community.activity !== "archived")
    .map((community) => {
      const metrics = metricsById[community.record.id] ?? {
        proposalCount: 0,
        recentVoteCount: 0,
        lastActivityAt: null,
      };
      return {
        community,
        metrics,
        activityScore: scoreCommunityActivity(metrics),
      };
    });

  const active = entries
    .filter((entry) => entry.activityScore > 0)
    .sort((a, b) => {
      if (b.activityScore !== a.activityScore) {
        return b.activityScore - a.activityScore;
      }
      const timeA = a.metrics.lastActivityAt ?? "";
      const timeB = b.metrics.lastActivityAt ?? "";
      if (timeB !== timeA) return timeB.localeCompare(timeA);
      return b.community.record.createdAtLedger - a.community.record.createdAtLedger;
    });

  const inactive = entries
    .filter((entry) => entry.activityScore === 0)
    .sort(
      (a, b) => b.community.record.createdAtLedger - a.community.record.createdAtLedger,
    );

  return { active, inactive };
}
