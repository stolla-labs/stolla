import { Buffer } from "buffer";
import { beforeEach, describe, expect, it } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import {
  evaluateClaimEligibility,
  parseAllowlistInput,
  recordClaimForWallet,
  saveClaimCampaign,
} from "./claimCampaign";

const addr = (seed: number) =>
  StrKey.encodeEd25519PublicKey(Buffer.alloc(32, seed));

const OWNER = addr(1);
const ALICE = addr(2);
const BOB = addr(3);

describe("allowlist claim campaign (#480)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("parses CSV and JSON allowlists and enforces owner permission", () => {
    const csv = parseAllowlistInput(`${ALICE}, bad-addr\n${BOB}`);
    expect(csv.valid).toEqual([ALICE, BOB]);
    expect(csv.invalid).toEqual(["bad-addr"]);

    const json = parseAllowlistInput(JSON.stringify([ALICE, ALICE]));
    expect(json.valid).toEqual([ALICE]);

    expect(() =>
      saveClaimCampaign("c1", {
        actorAddress: ALICE,
        communityOwner: OWNER,
        mode: "allowlist",
        status: "open",
        supplyCap: 10,
        allowlist: [ALICE],
      }),
    ).toThrow(/Only the community owner/i);
  });

  it("handles eligible, not-allowlisted, paused, exhausted, and already-claimed states", () => {
    const campaign = saveClaimCampaign("c1", {
      actorAddress: OWNER,
      communityOwner: OWNER,
      mode: "allowlist",
      status: "open",
      supplyCap: 2,
      allowlist: [ALICE],
    });

    expect(
      evaluateClaimEligibility({ campaign, walletAddress: ALICE }).status,
    ).toBe("eligible");
    expect(
      evaluateClaimEligibility({ campaign, walletAddress: BOB }).status,
    ).toBe("not-allowlisted");
    expect(
      evaluateClaimEligibility({
        campaign: { ...campaign, status: "paused" },
        walletAddress: ALICE,
      }).status,
    ).toBe("paused");

    const afterOne = recordClaimForWallet("c1", ALICE)!;
    expect(
      evaluateClaimEligibility({ campaign: afterOne, walletAddress: ALICE }).status,
    ).toBe("already-claimed");

    const afterTwo = recordClaimForWallet("c1", BOB)!;
    expect(
      evaluateClaimEligibility({ campaign: afterTwo, walletAddress: addr(4) }).status,
    ).toBe("exhausted");
  });
});
