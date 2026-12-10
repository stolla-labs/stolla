import { describe, expect, it } from "vitest";
import { rankExploreCommunities, scoreCommunityActivity } from "./explore";
import type { Community } from "./types";

function makeCommunity(id: string, name: string, createdAtLedger: number): Community {
  return {
    record: {
      id,
      nftContract: "CNFT",
      governorContract: `CGOV_${id}`,
      creator: "GCREATOR",
      communityOwner: "GOWNER",
      createdAtLedger,
      creationIndex: 1,
      metadataUri: "ipfs://cid",
      metadataHash: "ab".repeat(32),
      metadataSchemaVersion: 1,
    },
    metadata: {
      schemaVersion: 1,
      name,
      description: `${name} description`,
      externalLinks: [],
    },
    metadataError: null,
    governance: {
      votingDelay: 1,
      votingPeriod: 100,
      proposalThreshold: "1",
      quorum: "1",
      unavailableFields: [],
    },
    activity: "active",
  };
}

describe("explore community ranking (#477)", () => {
  it("scores proposals higher than single votes and separates zero-activity communities", () => {
    const low = makeCommunity("low", "Low Activity", 10);
    const high = makeCommunity("high", "High Activity", 20);
    const idle = makeCommunity("idle", "Idle DAO", 30);

    expect(
      scoreCommunityActivity({ proposalCount: 2, recentVoteCount: 4, lastActivityAt: null }),
    ).toBe(10);

    const ranked = rankExploreCommunities([low, idle, high], {
      low: { proposalCount: 1, recentVoteCount: 1, lastActivityAt: "2026-06-01T00:00:00Z" },
      high: { proposalCount: 3, recentVoteCount: 8, lastActivityAt: "2026-06-05T00:00:00Z" },
      idle: { proposalCount: 0, recentVoteCount: 0, lastActivityAt: null },
    });

    expect(ranked.active.map((e) => e.community.record.id)).toEqual(["high", "low"]);
    expect(ranked.inactive.map((e) => e.community.record.id)).toEqual(["idle"]);
  });

  it("excludes archived communities from Explore results", () => {
    const archived: Community = {
      ...makeCommunity("arch", "Archived DAO", 10),
      activity: "archived",
    };
    const ranked = rankExploreCommunities([archived], {
      arch: { proposalCount: 5, recentVoteCount: 20, lastActivityAt: "2026-06-05T00:00:00Z" },
    });
    expect(ranked.active).toHaveLength(0);
    expect(ranked.inactive).toHaveLength(0);
  });
});
