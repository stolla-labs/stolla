import { describe, expect, it } from "vitest";
import { ProposalState } from "@/lib/proposalState";
import {
  aggregateCreatorAnalytics,
  canViewCreatorAnalytics,
  LEDGERS_PER_DAY,
  serializeCreatorAnalyticsCsv,
  type CreatorAnalyticsInput,
} from "./creator-analytics";
import { decodeMembershipEvent } from "./creator-analytics-load";

const OWNER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";
const B = "GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3";
const C = "GACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQJEMO";
const D = "GADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOZPI";

const LATEST = 2_000_000;

function fixtureCommunity(): CreatorAnalyticsInput {
  return {
    latestLedger: LATEST,
    rosterAddresses: [A, B, C, D],
    rosterHasMore: false,
    totalSupply: 4,
    membershipEvents: [
      { ledger: 1_700_000, tokenId: 0, from: null, to: A },
      { ledger: 1_800_000, tokenId: 1, from: null, to: B },
      { ledger: 1_950_000, tokenId: 2, from: null, to: C },
      { ledger: 1_990_000, tokenId: 3, from: null, to: D },
    ],
    proposals: [
      {
        id: "aa",
        createdLedger: 1_980_000,
        voteSnapshot: 1_980_010,
        voteEnd: 1_981_000,
        state: ProposalState.Succeeded,
      },
      {
        id: "bb",
        createdLedger: 1_985_000,
        voteSnapshot: 1_985_010,
        voteEnd: 1_986_000,
        state: ProposalState.Defeated,
      },
      {
        id: "cc",
        createdLedger: 1_600_000,
        voteSnapshot: 1_600_010,
        voteEnd: 1_601_000,
        state: ProposalState.Succeeded,
      },
      {
        id: "dd",
        createdLedger: 1_995_000,
        voteSnapshot: 1_995_010,
        voteEnd: 1_996_000,
        state: ProposalState.Active,
      },
    ],
    votes: [
      { proposalId: "aa", voter: A, ledger: 1_980_020 },
      { proposalId: "aa", voter: B, ledger: 1_980_040 },
      { proposalId: "bb", voter: A, ledger: 1_985_040 },
      { proposalId: "cc", voter: C, ledger: 1_600_030 },
    ],
    historyPartial: false,
    computedAt: "2026-12-21T00:00:00.000Z",
  };
}

describe("creator analytics owner gate", () => {
  it("allows only the community owner", () => {
    expect(canViewCreatorAnalytics(OWNER, OWNER)).toBe(true);
    expect(canViewCreatorAnalytics(OTHER, OWNER)).toBe(false);
    expect(canViewCreatorAnalytics(null, OWNER)).toBe(false);
  });
});

describe("aggregateCreatorAnalytics fixtures", () => {
  it("computes expected turnout from a fixture community", () => {
    const snapshot = aggregateCreatorAnalytics(fixtureCommunity(), "all");
    // Unique voters A, B, C over 4 eligible holders → 75%.
    expect(snapshot.activeVoters).toBe(3);
    expect(snapshot.eligible).toBe(4);
    expect(snapshot.turnoutPercent).toBe(75);
    expect(snapshot.currentMembers).toBe(4);
    expect(snapshot.proposalPassRatePercent).toBe(66.7);
    expect(snapshot.closedProposalCount).toBe(3);
    expect(snapshot.passedProposalCount).toBe(2);
    // First-vote delays: aa=10, bb=30, cc=20 → median 20.
    expect(snapshot.medianTimeToFirstVoteLedgers).toBe(20);
    expect(snapshot.membersOverTime.at(-1)).toEqual({
      ledger: LATEST,
      members: 4,
    });
    expect(snapshot.freshnessLabel).toContain("ledger 2000000");
    expect(snapshot.caveats.some((item) => item.includes("current unique roster"))).toBe(
      true,
    );
  });

  it("filters the 7d window and reports zeros for an empty community", () => {
    const recent = aggregateCreatorAnalytics(fixtureCommunity(), "7d");
    const start = LATEST - 7 * LEDGERS_PER_DAY;
    expect(recent.rangeStartLedger).toBe(start);
    // Only votes after the 7d start: aa and bb (A and B). C voted earlier.
    expect(recent.activeVoters).toBe(2);
    expect(recent.turnoutPercent).toBe(50);
    expect(recent.closedProposalCount).toBe(2);
    expect(recent.proposalPassRatePercent).toBe(50);

    const empty = aggregateCreatorAnalytics(
      {
        latestLedger: LATEST,
        rosterAddresses: [],
        rosterHasMore: false,
        totalSupply: 0,
        membershipEvents: [],
        votes: [],
        proposals: [],
        historyPartial: true,
        computedAt: "2026-12-21T00:00:00.000Z",
      },
      "all",
    );
    expect(empty.empty).toBe(true);
    expect(empty.currentMembers).toBe(0);
    expect(empty.turnoutPercent).toBe(0);
    expect(empty.proposalPassRatePercent).toBe(0);
    expect(empty.medianTimeToFirstVoteLedgers).toBeNull();
    expect(empty.caveats.some((item) => item.includes("partial"))).toBe(true);
  });

  it("exports the underlying series as CSV", () => {
    const input = fixtureCommunity();
    const snapshot = aggregateCreatorAnalytics(input, "all");
    const csv = serializeCreatorAnalyticsCsv(input, snapshot);
    expect(csv.startsWith("recordType,range,ledger,members,proposalId,voter")).toBe(true);
    expect(csv).toContain("members,all,");
    expect(csv).toContain("vote,all,1980020,,aa,");
    expect(csv).toContain("summary,all,2000000,4");
    expect(csv).toContain(",4,3,75");
  });
});

describe("decodeMembershipEvent", () => {
  it("reads mint and transfer topics used by the NFT contract", () => {
    expect(
      decodeMembershipEvent({
        ledger: 10,
        topic: ["transfer", A, B],
        value: 3,
      }),
    ).toEqual({ ledger: 10, tokenId: 3, from: A, to: B });

    expect(
      decodeMembershipEvent({
        ledger: 11,
        topic: ["mint", A],
        value: 4,
      }),
    ).toEqual({ ledger: 11, tokenId: 4, from: null, to: A });
  });
});
