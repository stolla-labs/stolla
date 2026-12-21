import { describe, expect, it } from "vitest";
import { IpfsPinError } from "@/lib/ipfs/pin";
import {
  mapPinError,
  mapTransactionError,
  TRANSACTION_ERROR_CATALOG,
  TRANSACTION_ERROR_CATEGORIES,
} from "@/lib/transactionErrors";

describe("mapTransactionError", () => {
  it("exposes a finite category set with catalog copy", () => {
    expect(TRANSACTION_ERROR_CATEGORIES).toEqual([
      "wallet_rejected",
      "wallet_unavailable",
      "simulation_failed",
      "rpc_unavailable",
      "send_failed",
      "confirmation_timeout",
      "still_pending",
      "already_voted",
      "contract_error",
      "pin_config",
      "pin_validation",
      "pin_failed",
      "unknown",
    ]);
    for (const code of TRANSACTION_ERROR_CATEGORIES) {
      const entry = TRANSACTION_ERROR_CATALOG[code];
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.body.length).toBeGreaterThan(0);
      expect(entry.cta.length).toBeGreaterThan(0);
    }
  });

  it.each([
    [
      "wallet_rejected",
      new Error("User rejected the request"),
      "You rejected the wallet request",
    ],
    [
      "wallet_unavailable",
      new Error("Freighter is not installed"),
      "No wallet is available",
    ],
    [
      "simulation_failed",
      new Error("Simulation failed: insufficient resources"),
      "could not be simulated",
    ],
    [
      "rpc_unavailable",
      new Error("Failed to fetch"),
      "temporarily unreachable",
    ],
    [
      "send_failed",
      new Error("SendTransaction failed with status ERROR"),
      "could not be submitted",
    ],
    [
      "confirmation_timeout",
      new Error("Confirmation timeout after 30s"),
      "Confirmation timed out",
    ],
    [
      "still_pending",
      new Error("TransactionStillPending: Waited 30 seconds"),
      "still pending on the network",
    ],
    [
      "already_voted",
      new Error("HostError: Error(Contract, #5016) AlreadyVoted"),
      "already voted",
    ],
    [
      "contract_error",
      new Error("HostError: Error(Contract, #3) Unauthorized"),
      "contract rejected",
    ],
    [
      "unknown",
      new Error("weird opaque blob"),
      "Something went wrong",
    ],
  ] as const)(
    "maps %s to stable user-facing copy",
    (category, error, messagePart) => {
      const mapped = mapTransactionError(error);
      expect(mapped.category).toBe(category);
      expect(mapped.code).toBe(category);
      expect(mapped.message).toMatch(new RegExp(messagePart, "i"));
      expect(mapped.body).toBe(mapped.message);
      expect(mapped.title).toBe(TRANSACTION_ERROR_CATALOG[category].title);
      expect(mapped.cta).toBe(TRANSACTION_ERROR_CATALOG[category].cta);
      expect(mapped.diagnostic).toBe(error.message);
      expect(mapped.message).not.toContain("XDR");
      expect(mapped.message).not.toContain(error.message);
    },
  );

  it.each([
    ["tx_insufficient_fee", "send_failed"],
    ["invoke_host_function_trapped", "contract_error"],
    ["Account not found: GABC", "unknown"],
    ["JSON-RPC error: -32603 Internal error", "unknown"],
    ["Request failed with status 502", "unknown"],
    ["getHealth failed", "unknown"],
  ] as const)("maps representative SDK/RPC string %s", (raw, category) => {
    const mapped = mapTransactionError(new Error(raw));
    expect(mapped.category).toBe(category);
    expect(mapped.message).not.toBe(raw);
    expect(mapped.message.toLowerCase()).not.toContain(raw.toLowerCase());
  });

  it("maps tx_insufficient_fee from sendTransaction as a submission failure", () => {
    const mapped = mapTransactionError(
      new Error("SendTransaction failed: tx_insufficient_fee"),
    );
    expect(mapped.category).toBe("send_failed");
    expect(mapped.message).toMatch(/could not be submitted/i);
  });

  it("maps a trapped host function as a contract error", () => {
    const mapped = mapTransactionError(
      new Error("HostError: Error(WasmVm, InvalidAction) trap"),
    );
    expect(mapped.category).toBe("contract_error");
    expect(mapped.message).toMatch(/contract rejected/i);
  });

  it("does not describe wallet rejection as RPC or contract failure", () => {
    const mapped = mapTransactionError(
      new Error("User declined to sign the transaction"),
    );
    expect(mapped.category).toBe("wallet_rejected");
    expect(mapped.message.toLowerCase()).not.toContain("rpc");
    expect(mapped.message.toLowerCase()).not.toContain("contract");
    expect(mapped.message.toLowerCase()).not.toContain("network");
  });

  it("does not describe a still-pending transaction as failed", () => {
    const mapped = mapTransactionError(
      new Error("Waited 20 seconds for transaction to complete, but it is still pending"),
    );
    expect(mapped.category).toBe("still_pending");
    expect(mapped.message.toLowerCase()).toContain("pending");
    expect(mapped.message.toLowerCase()).not.toMatch(/\bfailed\b/);
    expect(mapped.retryable).toBe(false);
  });

  it("uses a safe fallback for non-error values", () => {
    const mapped = mapTransactionError({ secret: "do-not-leak", xdr: "AAAA" });
    expect(mapped.category).toBe("unknown");
    expect(mapped.message).toMatch(/try again/i);
    expect(mapped.diagnostic).toBeNull();
    expect(mapped.showDetail).toBe(false);
    expect(JSON.stringify(mapped)).not.toContain("do-not-leak");
    expect(JSON.stringify(mapped)).not.toContain("AAAA");
  });

  it.each([
    [5001, "already exists"],
    [5002, "voting power"],
    [5003, "at least one proposal action"],
    [5004, "matching lengths"],
    [5021, "too long"],
  ])("explains Governor propose error #%i", (code, message) => {
    const mapped = mapTransactionError(new Error(`HostError: Error(Contract, #${code})`), "governor_propose");
    expect(mapped.category).toBe("contract_error");
    expect(mapped.message).toMatch(new RegExp(message, "i"));
    expect(mapped.code).toBe("contract_error");
    expect(mapped.title).toBe(TRANSACTION_ERROR_CATALOG.contract_error.title);
    expect(mapped.message).not.toContain("HostError");
  });

  it("maps Governor propose threshold, duplicate, and simulation-auth failures", () => {
    const threshold = mapTransactionError(
      new Error("HostError: Error(Contract, #5002) InsufficientProposerVotes"),
    );
    expect(threshold.category).toBe("contract_error");
    expect(threshold.message).toMatch(/voting power/i);
    expect(threshold.message).toMatch(/delegat/i);
    expect(threshold.message).not.toContain("HostError");

    const duplicate = mapTransactionError(
      new Error("HostError: Error(Contract, #5001) ProposalAlreadyExists"),
    );
    expect(duplicate.category).toBe("contract_error");
    expect(duplicate.message).toMatch(/already exists/i);

    const auth = mapTransactionError(
      new Error("simulation failed: HostError: Error(Auth, InvalidAction)"),
    );
    expect(auth.category).toBe("simulation_failed");
    expect(auth.message).toMatch(/authorize/i);
    expect(auth.message).toMatch(/wallet/i);
  });

  it("keeps unknown errors generic and flags collapsible detail", () => {
    const mapped = mapTransactionError(new Error("weird opaque blob"));
    expect(mapped.category).toBe("unknown");
    expect(mapped.message).toMatch(/Something went wrong/i);
    expect(mapped.message).not.toContain("weird opaque blob");
    expect(mapped.diagnostic).toBe("weird opaque blob");
    expect(mapped.showDetail).toBe(true);
  });

  it("keeps pin/config errors distinct from wallet rejection", () => {
    const config = mapPinError(
      new IpfsPinError(
        "config",
        "IPFS pinning is not configured on this server. Set PINATA_JWT before creating communities or minting.",
      ),
    );
    expect(config.category).toBe("pin_config");
    expect(config.retryable).toBe(false);
    expect(config.message).toMatch(/PINATA_JWT/);
    expect(config.message).toMatch(/Retrying will not help/);
    expect(config.message.toLowerCase()).not.toContain("wallet");
    expect(config.message.toLowerCase()).not.toContain("rejected");

    const rejectedPinText = mapTransactionError(
      new Error("Pin request rejected by provider"),
    );
    expect(rejectedPinText.category).toBe("pin_failed");
    expect(rejectedPinText.category).not.toBe("wallet_rejected");
  });

  it("maps pin validation and provider failures through the catalog", () => {
    const validation = mapPinError(
      new IpfsPinError("validation", "Images must be at most 5 MB."),
    );
    expect(validation.category).toBe("pin_validation");
    expect(validation.retryable).toBe(false);
    expect(validation.message).toMatch(/at most 5 MB/);

    const provider = mapPinError(
      new IpfsPinError("provider", "Pinata is unavailable."),
    );
    expect(provider.category).toBe("pin_failed");
    expect(provider.retryable).toBe(true);
    expect(provider.message).toBe("Pinata is unavailable.");
  });
});
