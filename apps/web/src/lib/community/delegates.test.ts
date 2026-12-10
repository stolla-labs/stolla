import { beforeEach, describe, expect, it } from "vitest";
import {
  fetchDelegatesLeaderboard,
  filterAndSortDelegates,
  readDelegateStatements,
  saveDelegateStatement,
} from "./delegates";

describe("community delegates leaderboard (#489)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("aggregates delegators, ranks by voting power, and excludes undelegated holders", async () => {
    const owners: Record<number, string> = {
      0: "GMEMBER1",
      1: "GMEMBER2",
      2: "GMEMBER3",
    };
    const delegates: Record<string, string | null> = {
      GMEMBER1: "GDELEGATE_A",
      GMEMBER2: "GDELEGATE_A",
      GMEMBER3: null,
    };
    const votes: Record<string, bigint> = {
      GDELEGATE_A: BigInt(5),
    };

    const leaderboard = await fetchDelegatesLeaderboard({
      nftContractId: "CNFT1",
      client: {
        get_total_supply: async () => ({ result: 3 }),
        owner_of: async ({ token_id }) => ({ result: owners[token_id] }),
        get_delegate: async ({ account }) => ({ result: delegates[account] ?? null }),
        get_votes: async ({ account }) => ({ result: votes[account] ?? BigInt(0) }),
      },
    });

    expect(leaderboard).toEqual([
      { address: "GDELEGATE_A", votingPower: BigInt(5), delegatorCount: 2 },
    ]);
  });

  it("sorts by delegator count, filters by search query, and persists statements", () => {
    const entries = [
      { address: "GALPHA111111", votingPower: BigInt(10), delegatorCount: 1 },
      { address: "GBETA222222", votingPower: BigInt(6), delegatorCount: 4 },
    ];
    saveDelegateStatement("c1", "GBETA222222", "Focused on developer grants.");
    const statements = readDelegateStatements("c1");

    expect(filterAndSortDelegates(entries, { sortBy: "power" })[0].address).toBe(
      "GALPHA111111",
    );
    expect(filterAndSortDelegates(entries, { sortBy: "delegators" })[0].address).toBe(
      "GBETA222222",
    );
    expect(
      filterAndSortDelegates(entries, { query: "developer grants", statements }).map(
        (e) => e.address,
      ),
    ).toEqual(["GBETA222222"]);
  });
});
