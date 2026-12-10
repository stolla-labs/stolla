import { Buffer } from "buffer";
import { Address, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import {
  TREASURY_PAY_FUNCTION,
  type ProposalActionRecord,
} from "@/lib/proposal-actions/decode";
import { truncateMiddle } from "@/lib/truncate";

export const STELLAR_TOKEN_DECIMALS = 7;
export const MAX_I128 = (BigInt(1) << BigInt(127)) - BigInt(1);
export const MAX_MEMO_BYTES = 64;

export type SpendAssetOption = {
  id: string;
  symbol: string;
  name: string;
  contractId: string;
  decimals: number;
};

export function getSpendAssetOptions(
  network: "testnet" | "mainnet" = "testnet",
): SpendAssetOption[] {
  const configuredUsdc = process.env.NEXT_PUBLIC_USDC_SAC_CONTRACT_ID?.trim() ?? "";
  const configuredXlm = process.env.NEXT_PUBLIC_XLM_SAC_CONTRACT_ID?.trim() ?? "";
  return [
    {
      id: "usdc",
      symbol: "USDC",
      name:
        network === "mainnet"
          ? "USD Coin (Mainnet USDC SAC)"
          : "USD Coin (Testnet USDC SAC)",
      contractId: configuredUsdc,
      decimals: STELLAR_TOKEN_DECIMALS,
    },
    ...(configuredXlm
      ? [
          {
            id: "xlm",
            symbol: "XLM",
            name: "Stellar Lumens (XLM SAC)",
            contractId: configuredXlm,
            decimals: STELLAR_TOKEN_DECIMALS,
          },
        ]
      : []),
  ];
}

export type TreasurySpendDraftInput = {
  treasuryContractId: string;
  assetContractId: string;
  assetSymbol: string;
  decimals?: number;
  recipient: string;
  amount: string;
  memo: string;
};

export type TreasurySpendValidationErrors = Partial<
  Record<"treasuryContractId" | "assetContractId" | "recipient" | "amount" | "memo", string>
>;

/**
 * Parses a decimal string into base integer units without floating-point rounding.
 * Rejects dust (<= 0), excessive fractional precision, or signed 128-bit overflow.
 */
export function parseDecimalAssetAmount(
  rawInput: string,
  decimals = STELLAR_TOKEN_DECIMALS,
): { ok: true; rawAmount: bigint; normalized: string } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: "Amount is required." };
  }
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return { ok: false, error: "Amount must be a positive decimal number." };
  }
  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > decimals) {
    return {
      ok: false,
      error: `Amount supports at most ${decimals} decimal places (minimum 0.0000001).`,
    };
  }

  const paddedFrac = fracPart.padEnd(decimals, "0");
  const combined = BigInt(`${wholePart}${paddedFrac}`);
  if (combined <= BigInt(0)) {
    return {
      ok: false,
      error: "Amount must be greater than zero (above 1 stroop dust).",
    };
  }
  if (combined > MAX_I128) {
    return { ok: false, error: "Amount exceeds the maximum supported i128 range." };
  }

  const cleanFrac = fracPart.replace(/0+$/, "");
  const normalizedWhole = BigInt(wholePart).toString();
  const normalized = cleanFrac ? `${normalizedWhole}.${cleanFrac}` : normalizedWhole;

  return { ok: true, rawAmount: combined, normalized };
}

export function isValidStellarTarget(address: string): boolean {
  const clean = address.trim();
  return (
    StrKey.isValidEd25519PublicKey(clean) || StrKey.isValidContract(clean)
  );
}

export function validateTreasurySpendDraft(input: TreasurySpendDraftInput): {
  errors: TreasurySpendValidationErrors;
  warnings: string[];
  rawAmount: bigint | null;
  normalizedAmount: string | null;
} {
  const errors: TreasurySpendValidationErrors = {};
  const warnings: string[] = [];

  const treasury = input.treasuryContractId.trim();
  const asset = input.assetContractId.trim();
  const recipient = input.recipient.trim();
  const memo = input.memo.trim();
  const decimals = input.decimals ?? STELLAR_TOKEN_DECIMALS;

  if (!treasury || !StrKey.isValidContract(treasury)) {
    errors.treasuryContractId =
      "Treasury contract must be a valid Stellar C... contract ID.";
  }

  if (!asset || !StrKey.isValidContract(asset)) {
    errors.assetContractId =
      "Asset contract must be a valid Stellar SAC contract ID (C...).";
  }

  if (!recipient || !isValidStellarTarget(recipient)) {
    errors.recipient =
      "Recipient must be a valid Stellar account (G...) or contract (C...).";
  } else if (treasury && recipient === treasury) {
    errors.recipient = "Recipient cannot be the Treasury contract itself.";
  }

  const parsedAmount = parseDecimalAssetAmount(input.amount, decimals);
  let rawAmount: bigint | null = null;
  let normalizedAmount: string | null = null;
  if (!parsedAmount.ok) {
    errors.amount = parsedAmount.error;
  } else {
    rawAmount = parsedAmount.rawAmount;
    normalizedAmount = parsedAmount.normalized;
  }

  if (new TextEncoder().encode(memo).byteLength > MAX_MEMO_BYTES) {
    errors.memo = `Memo must be ${MAX_MEMO_BYTES} UTF-8 bytes or fewer.`;
  }

  if (
    !errors.recipient &&
    StrKey.isValidEd25519PublicKey(recipient) &&
    input.assetSymbol === "USDC"
  ) {
    warnings.push(
      "Ensure this G... recipient already holds a USDC trustline on Stellar before execution, or transfer settlement will fail.",
    );
  }

  return { errors, warnings, rawAmount, normalizedAmount };
}

export function formatTreasurySpendSummary(input: {
  normalizedAmount: string;
  assetSymbol: string;
  recipient: string;
  memo?: string;
}): string {
  const base = `Send ${input.normalizedAmount} ${input.assetSymbol} to ${truncateMiddle(
    input.recipient.trim(),
    6,
    4,
  )} after timelock`;
  const cleanMemo = input.memo?.trim();
  return cleanMemo ? `${base} (${cleanMemo})` : base;
}

/**
 * Encodes a validated Treasury `pay(asset, recipient, amount, reference)` action
 * matching ADR-006 / `proposal-actions/decode.ts`.
 */
export function encodeTreasurySpendAction(input: {
  treasuryContractId: string;
  assetContractId: string;
  recipient: string;
  rawAmount: bigint;
  memo?: string;
}): ProposalActionRecord {
  const memoBytes = Buffer.from((input.memo ?? "").trim(), "utf8");
  return {
    targets: [input.treasuryContractId.trim()],
    functions: [TREASURY_PAY_FUNCTION],
    args: [
      [
        Address.fromString(input.assetContractId.trim()).toScVal(),
        Address.fromString(input.recipient.trim()).toScVal(),
        nativeToScVal(input.rawAmount, { type: "i128" }),
        xdr.ScVal.scvBytes(memoBytes),
      ],
    ],
  };
}
