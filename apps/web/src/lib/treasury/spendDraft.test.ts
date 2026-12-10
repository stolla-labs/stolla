import { Buffer } from "buffer";
import { describe, expect, it } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import { decodeProposalActions } from "@/lib/proposal-actions/decode";
import {
  encodeTreasurySpendAction,
  formatTreasurySpendSummary,
  parseDecimalAssetAmount,
  validateTreasurySpendDraft,
} from "./spendDraft";

const TREASURY = StrKey.encodeContract(Buffer.alloc(32, 1));
const ASSET_USDC = StrKey.encodeContract(Buffer.alloc(32, 2));
const RECIPIENT = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));

describe("USDC treasury spend drafts (#490)", () => {
  it("parses decimal asset amounts precisely and rejects dust, excess precision, and i128 overflow", () => {
    expect(parseDecimalAssetAmount("250.5")).toEqual({
      ok: true,
      rawAmount: BigInt(2_505_000_000),
      normalized: "250.5",
    });
    expect(parseDecimalAssetAmount("0")).toMatchObject({ ok: false });
    expect(parseDecimalAssetAmount("0.00000001")).toMatchObject({ ok: false });
    expect(parseDecimalAssetAmount("-5")).toMatchObject({ ok: false });
    expect(parseDecimalAssetAmount("9999999999999999999999999999999999999")).toMatchObject({
      ok: false,
    });
  });

  it("blocks invalid recipients or treasury self-payment and surfaces G-account trustline warning", () => {
    const invalid = validateTreasurySpendDraft({
      treasuryContractId: TREASURY,
      assetContractId: ASSET_USDC,
      assetSymbol: "USDC",
      recipient: TREASURY,
      amount: "100",
      memo: "ops",
    });
    expect(invalid.errors.recipient).toMatch(/Treasury contract itself/i);

    const valid = validateTreasurySpendDraft({
      treasuryContractId: TREASURY,
      assetContractId: ASSET_USDC,
      assetSymbol: "USDC",
      recipient: RECIPIENT,
      amount: "100",
      memo: "ops",
    });
    expect(valid.errors).toEqual({});
    expect(valid.warnings[0]).toMatch(/trustline/i);
  });

  it("round-trips encoded Treasury.pay action cleanly through decodeProposalActions", () => {
    const record = encodeTreasurySpendAction({
      treasuryContractId: TREASURY,
      assetContractId: ASSET_USDC,
      recipient: RECIPIENT,
      rawAmount: BigInt(1_250_000_000),
      memo: "Grant #1",
    });

    const decoded = decodeProposalActions(record, {
      treasuryContractId: TREASURY,
    });
    expect(decoded.kind).toBe("actions");
    if (decoded.kind !== "actions") return;

    expect(decoded.actions[0]).toEqual({
      kind: "treasury_payment",
      target: TREASURY,
      asset: ASSET_USDC,
      recipient: RECIPIENT,
      amount: BigInt(1_250_000_000),
      reference: Buffer.from("Grant #1", "utf8").toString("hex"),
      targetVerified: true,
    });

    expect(
      formatTreasurySpendSummary({
        normalizedAmount: "125",
        assetSymbol: "USDC",
        recipient: RECIPIENT,
        memo: "Grant #1",
      }),
    ).toContain("Send 125 USDC to ");
  });
});
