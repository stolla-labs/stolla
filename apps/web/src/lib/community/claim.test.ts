import { describe, expect, it } from "vitest";
import { MOCK_ACCOUNT_ALICE, MOCK_ACCOUNT_BOB, MOCK_ACCOUNT_CAROL } from "@/test-support/stellar/fixtures";
import { buildAllowlist, claimDenial, parseAllowlist, sameRoot, type ClaimCampaign } from "./claim";

const campaign: ClaimCampaign = {
  id: 1, root: null, allowlist_uri: "", token_uri: "ipfs://token", cap: 2,
  claimed: 0, active: true, ends_at_ledger: 100,
};

describe("claim allowlists", () => {
  it("accepts CSV and JSON, then produces a deterministic proof for an eligible wallet", async () => {
    const csv = `address\n${MOCK_ACCOUNT_BOB}\n${MOCK_ACCOUNT_ALICE}\n${MOCK_ACCOUNT_CAROL}`;
    const addresses = parseAllowlist(csv);
    expect(addresses).toEqual(parseAllowlist(JSON.stringify([MOCK_ACCOUNT_CAROL, MOCK_ACCOUNT_ALICE, MOCK_ACCOUNT_BOB])));
    const result = await buildAllowlist(addresses, MOCK_ACCOUNT_ALICE);
    expect(result.proof).toHaveLength(2);
    expect(sameRoot(result.root, (await buildAllowlist(addresses)).root)).toBe(true);
    expect((await buildAllowlist(addresses, "not-in-list")).proof).toBeNull();
  });

  it("rejects malformed or duplicate addresses before publishing", () => {
    expect(() => parseAllowlist("address\ninvalid")).toThrow(/invalid/i);
    expect(() => parseAllowlist(`${MOCK_ACCOUNT_ALICE}\n${MOCK_ACCOUNT_ALICE}`)).toThrow(/duplicate/i);
  });
});

describe("claim eligibility messages", () => {
  it("explains ineligible, exhausted, already claimed, and closed states", () => {
    expect(claimDenial({ ...campaign, root: new Uint8Array(32) }, false, false, 1)).toMatch(/not on.*allowlist/i);
    expect(claimDenial({ ...campaign, claimed: 2 }, false, true, 1)).toMatch(/taken/i);
    expect(claimDenial(campaign, true, true, 1)).toMatch(/already claimed/i);
    expect(claimDenial({ ...campaign, active: false }, false, true, 1)).toMatch(/closed/i);
    expect(claimDenial(campaign, false, true, 100)).toMatch(/closed/i);
    expect(claimDenial(campaign, false, true, 1)).toBeNull();
  });
});
