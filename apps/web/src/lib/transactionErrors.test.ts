import { describe, expect, it } from "vitest";
import {
  mapTransactionError,
  TRANSACTION_ERROR_CATEGORIES,
} from "@/lib/transactionErrors";

describe("mapTransactionError", () => {
  it("exposes a finite category set", () => {
    expect(TRANSACTION_ERROR_CATEGORIES).toEqual([
      "wallet_rejected",
      "wallet_unavailable",
      "simulation_failed",
      "rpc_unavailable",
      "send_failed",
      "confirmation_timeout",
      "still_pending",
      "contract_error",
      "pin_error",
      "config_error",
      "unknown",
    ]);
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
      "contract_error",
      new Error("HostError: Error(Contract, #5016) AlreadyVoted"),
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
      expect(mapped.message).toMatch(new RegExp(messagePart, "i"));
      expect(mapped.title.length).toBeGreaterThan(0);
      expect(mapped.body).toBe(mapped.message);
      expect(mapped.cta.length).toBeGreaterThan(0);
      expect(mapped.diagnostic).toBe(error.message);
      expect(mapped.message).not.toContain("XDR");
      expect(mapped.message).not.toContain(error.message);
    },
  );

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
    expect(JSON.stringify(mapped)).not.toContain("do-not-leak");
    expect(JSON.stringify(mapped)).not.toContain("AAAA");
  });

  it("separates pin/IPFS and configuration errors from wallet rejection", () => {
    const pinMapped = mapTransactionError(new Error("IPFS pin failed for metadata JSON"));
    expect(pinMapped.category).toBe("pin_error");
    expect(pinMapped.title).toBe("Metadata upload failed");
    expect(pinMapped.cta.length).toBeGreaterThan(0);

    const cfgMapped = mapTransactionError(new Error("PINATA_JWT is not configured"));
    expect(cfgMapped.category).toBe("config_error");
    expect(cfgMapped.title).toBe("Configuration error");
    expect(cfgMapped.retryable).toBe(false);
  });
});
