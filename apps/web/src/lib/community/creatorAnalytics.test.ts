import { describe, expect, it } from "vitest";
import { ProposalState } from "@/lib/proposalState";
import {
  canViewCreatorAnalytics,
  computeCreatorAnalytics,
  serializeCreatorAnalyticsCsv,
} from "./creatorAnalytics";

describe("creator analytics (#485)", () => {
  it("computes turnout %, pass rate %, median time-to-first-vote, and respects window range", () => {
    const nowMs = Date.parse("2026-06-15T12:00:00.000Z");
    const report = computeCreatorAnalytics({
      memberCount: 4,
      range: "30d",
      nowMs,
      proposals: [
        {
          proposalId: "p1",
          createdAt: "2026-06-10T10:00:00.000Z",
          state: ProposalState.Succeeded,
        },
        {
          proposalId: "p2",
          createdAt: "2026-06-12T10:00:00.000Z",
          state: ProposalState.Defeated,
        },
        {
          proposalId: "old",
          createdAt: "2026-01-01T00:00:00.000Z",
          state: ProposalState.Executed,
        },
      ],
      votes: [
        { proposalId: "p1", voter: "GALICE", castAt: "2026-06-10T10:10:00.000Z" },
        { proposalId: "p1", voter: "GBOB", castAt: "2026-06-10T10:20:00.000Z" },
        { proposalId: "p2", voter: "GALICE", castAt: "2026-06-12T10:30:00.000Z" },
      ],
    });

    expect(report.totalProposals).toBe(2);
    expect(report.activeVoters).toBe(2);
    expect(report.turnoutPercent).toBe(50);
    expect(report.passRatePercent).toBe(50);
    // p1 first vote delta = 600s, p2 first vote delta = 1800s -> median = 1200s
    expect(report.medianTimeToFirstVoteSeconds).toBe(1200);
    expect(report.series).toEqual([
      { date: "2026-06-10", proposalsCreated: 1, votesCast: 2 },
      { date: "2026-06-12", proposalsCreated: 1, votesCast: 1 },
    ]);

    const csv = serializeCreatorAnalyticsCsv(report);
    expect(csv).toContain("date,proposals_created,votes_cast");
    expect(csv).toContain("2026-06-10,1,2");
  });

  it("gates analytics visibility to the community owner", () => {
    expect(canViewCreatorAnalytics("GOWNER", "GOWNER")).toBe(true);
    expect(canViewCreatorAnalytics("GOTHER", "GOWNER")).toBe(false);
    expect(canViewCreatorAnalytics(null, "GOWNER")).toBe(false);
  });
});
