import { describe, it, expect } from "vitest";
import { fmt, pct, quorumProgress, voteAlignment } from "./voteDisplay";

describe("pct", () => {
  it("returns 0 when the whole is zero (avoids division by zero)", () => {
    expect(pct(BigInt(100), BigInt(0))).toBe(0);
  });

  it("returns 0 when the whole is negative", () => {
    expect(pct(BigInt(100), -BigInt(5))).toBe(0);
  });

  it("computes a simple percentage", () => {
    expect(pct(BigInt(50), BigInt(100))).toBe(50);
    expect(pct(BigInt(25), BigInt(100))).toBe(25);
  });

  it("returns 100 when part equals whole", () => {
    expect(pct(BigInt(100), BigInt(100))).toBe(100);
  });

  it("clamps values above 100", () => {
    expect(pct(BigInt(150), BigInt(100))).toBe(100);
    expect(pct(BigInt(200), BigInt(100))).toBe(100);
  });

  it("clamps negative parts to 0", () => {
    expect(pct(-BigInt(10), BigInt(100))).toBe(0);
  });

  it("rounds down partial percentages", () => {
    // 1/3 of 100 = 33.33 -> 33
    expect(pct(BigInt(1), BigInt(3))).toBe(33);
    // 2/3 of 100 = 66.66 -> 66
    expect(pct(BigInt(2), BigInt(3))).toBe(66);
  });

  it("handles large bigint weights without precision loss", () => {
    const huge = BigInt(340282366920938463463374607431768211455);
    expect(pct(huge, huge)).toBe(100);
    expect(pct(BigInt(0), huge)).toBe(0);
    expect(pct(huge - BigInt(1), huge)).toBe(99);
  });
});

describe("fmt", () => {
  it("formats zero", () => {
    expect(fmt(BigInt(0))).toBe("0");
  });

  it("formats small integers", () => {
    expect(fmt(BigInt(7))).toBe("7");
    expect(fmt(BigInt(42))).toBe("42");
  });

  it("returns a non-empty string for large values", () => {
    expect(typeof fmt(BigInt(1000000))).toBe("string");
    expect(fmt(BigInt(1000000)).length).toBeGreaterThan(0);
  });
});

describe("quorumProgress", () => {
  const totals = (forVotes: bigint, abstain = BigInt(0), against = BigInt(0)) => ({
    for: forVotes, abstain, against, total: forVotes + abstain + against,
  });

  it("counts only For + Abstain, matching the Governor", () => {
    expect(quorumProgress(totals(BigInt(2), BigInt(1), BigInt(100)), BigInt(4)))
      .toEqual({ state: "pending", percent: 75, participating: BigInt(3), remaining: BigInt(1) });
  });

  it("compares huge bigint totals exactly at the quorum boundary", () => {
    const quorum = BigInt("340282366920938463463374607431768211455");
    expect(quorumProgress(totals(quorum - BigInt(1)), quorum)).toMatchObject({ state: "pending", percent: 99, remaining: BigInt(1) });
    expect(quorumProgress(totals(quorum), quorum)).toMatchObject({ state: "met", percent: 100, remaining: BigInt(0) });
    expect(quorumProgress(totals(quorum + BigInt(1)), quorum)).toMatchObject({ state: "met", percent: 100 });
  });

  it.each([null, undefined, BigInt(0), -BigInt(1)])("marks missing or invalid quorum unavailable (%s)", (quorum) => {
    expect(quorumProgress(totals(BigInt(0)), quorum)).toMatchObject({ state: "unavailable", percent: null });
  });
});

describe("voteAlignment", () => {
  const totals = (forVotes: bigint, againstVotes: bigint, abstainVotes = BigInt(0)) => ({
    for: forVotes,
    against: againstVotes,
    abstain: abstainVotes,
    total: forVotes + againstVotes + abstainVotes,
  });

  it("stays hidden when totals are missing or zero, or userVote is unknown", () => {
    expect(voteAlignment(null, 1).state).toBe("hidden");
    expect(voteAlignment(totals(BigInt(0), BigInt(0), BigInt(0)), 1).state).toBe("hidden");
    expect(voteAlignment(totals(BigInt(10), BigInt(2)), null).state).toBe("hidden");
    expect(voteAlignment(totals(BigInt(10), BigInt(2)), undefined).state).toBe("hidden");
  });

  it("reports aligned when user matches For or Against majority", () => {
    expect(voteAlignment(totals(BigInt(12), BigInt(4)), 1)).toMatchObject({
      state: "aligned",
      majority: "for",
      label: "With current majority",
    });
    expect(voteAlignment(totals(BigInt(3), BigInt(9)), 0)).toMatchObject({
      state: "aligned",
      majority: "against",
      label: "With current majority",
    });
  });

  it("uses neutral copy when user ballot differs from majority", () => {
    const result = voteAlignment(totals(BigInt(10), BigInt(2)), 0);
    expect(result).toMatchObject({
      state: "divergent",
      majority: "for",
      label: "Different from current majority",
    });
    expect(result.description).toContain("differs from the current For majority");
  });

  it("explains ties clearly", () => {
    const result = voteAlignment(totals(BigInt(5), BigInt(5)), 1);
    expect(result).toMatchObject({
      state: "tied",
      majority: "tie",
      label: "For and Against are tied",
    });
    expect(result.description).toContain("tied");
  });

  it("handles abstain-only and abstain-heavy tallies", () => {
    expect(voteAlignment(totals(BigInt(0), BigInt(0), BigInt(8)), 2)).toMatchObject({
      state: "abstain-only",
      majority: "none",
      abstainDominant: true,
    });
    const heavy = voteAlignment(totals(BigInt(6), BigInt(4), BigInt(20)), 1);
    expect(heavy).toMatchObject({
      state: "aligned",
      abstainDominant: true,
    });
    expect(heavy.description).toContain("Abstain currently represents the largest share");
    expect(voteAlignment(totals(BigInt(8), BigInt(3), BigInt(2)), 2)).toMatchObject({
      state: "abstained",
      majority: "for",
    });
  });
});
