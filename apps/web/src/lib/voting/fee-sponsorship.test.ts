import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  evaluateFirstVoteSponsorship,
  executeWithFirstVoteSponsorship,
  InMemorySponsorQuotaStore,
  resolveFirstVoteSponsorConfig,
  SponsorExhaustedError,
  type FirstVoteSponsorConfig,
} from "./fee-sponsorship";

const sponsorAddr = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 21));
const voterAddr = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 22));

function makeConfig(
  overrides: Partial<FirstVoteSponsorConfig> = {},
): FirstVoteSponsorConfig {
  return {
    enabled: true,
    sponsorLabel: "Stolla Community Pool",
    sponsorAddress: sponsorAddr,
    privilegedWritesAvailable: true,
    maxSponsoredPerDay: 50,
    ...overrides,
  };
}

describe("resolveFirstVoteSponsorConfig", () => {
  it("parses env configuration and ignores invalid sponsor addresses", () => {
    const valid = resolveFirstVoteSponsorConfig({
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ENABLED: "true",
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ADDRESS: sponsorAddr,
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_LABEL: "Genesis Sponsor",
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_DAILY_CAP: "25",
    });
    expect(valid.enabled).toBe(true);
    expect(valid.sponsorAddress).toBe(sponsorAddr);
    expect(valid.sponsorLabel).toBe("Genesis Sponsor");
    expect(valid.maxSponsoredPerDay).toBe(25);

    const bad = resolveFirstVoteSponsorConfig({
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ENABLED: "true",
      NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ADDRESS: "bad-address",
    });
    expect(bad.sponsorAddress).toBeNull();
  });
});

describe("first-vote sponsorship policy and execution", () => {
  it("sponsors the first vote in a community and routes the second vote through normal fee path", async () => {
    const store = new InMemorySponsorQuotaStore(10);
    const config = makeConfig();
    const runSponsoredTx = vi.fn(async () => "sponsored-hash-1");
    const runNormalTx = vi.fn(async () => "normal-hash-2");

    const firstVote = await executeWithFirstVoteSponsorship({
      config,
      communityId: "community-a",
      voterAddress: voterAddr,
      store,
      runSponsoredTx,
      runNormalTx,
    });

    expect(firstVote).toEqual({ result: "sponsored-hash-1", sponsored: true });
    expect(runSponsoredTx).toHaveBeenCalledTimes(1);
    expect(runNormalTx).not.toHaveBeenCalled();

    const secondVote = await executeWithFirstVoteSponsorship({
      config,
      communityId: "community-a",
      voterAddress: voterAddr,
      store,
      runSponsoredTx,
      runNormalTx,
    });

    expect(secondVote).toEqual({
      result: "normal-hash-2",
      sponsored: false,
      fallbackReason: "already_sponsored",
    });
    expect(runSponsoredTx).toHaveBeenCalledTimes(1);
    expect(runNormalTx).toHaveBeenCalledTimes(1);
  });

  it("falls back safely to normal fee path when sponsor budget is exhausted", async () => {
    const store = new InMemorySponsorQuotaStore(1);
    const config = makeConfig();
    const runSponsoredTx = vi.fn(async () => {
      throw new SponsorExhaustedError("budget depleted");
    });
    const runNormalTx = vi.fn(async () => "normal-fallback");

    const res = await executeWithFirstVoteSponsorship({
      config,
      communityId: "community-a",
      voterAddress: voterAddr,
      store,
      runSponsoredTx,
      runNormalTx,
    });

    expect(res).toEqual({
      result: "normal-fallback",
      sponsored: false,
      fallbackReason: "exhausted",
    });
    expect(runNormalTx).toHaveBeenCalledTimes(1);
    expect(store.hasUsedFirstVote("community-a", voterAddr)).toBe(false);
  });

  it("does not fall back or consume allowance when the user rejects wallet signing", async () => {
    const store = new InMemorySponsorQuotaStore(5);
    const config = makeConfig();
    const runSponsoredTx = vi.fn(async () => {
      throw new Error("User rejected the request");
    });
    const runNormalTx = vi.fn(async () => "should-not-run");

    await expect(
      executeWithFirstVoteSponsorship({
        config,
        communityId: "community-a",
        voterAddress: voterAddr,
        store,
        runSponsoredTx,
        runNormalTx,
      }),
    ).rejects.toThrow("User rejected the request");

    expect(runNormalTx).not.toHaveBeenCalled();
    expect(store.hasUsedFirstVote("community-a", voterAddr)).toBe(false);
    expect(store.getBudgetRemaining()).toBe(5);
  });

  it("blocks sponsorship when mainnet privileged writes gate (#356) is closed", () => {
    const eligibility = evaluateFirstVoteSponsorship({
      config: makeConfig({ privilegedWritesAvailable: false }),
      communityId: "community-a",
      voterAddress: voterAddr,
      store: new InMemorySponsorQuotaStore(10),
    });

    expect(eligibility).toEqual({
      eligible: false,
      fallbackToNormalFee: false,
      reason: "mainnet_writes_blocked",
    });
  });
});
