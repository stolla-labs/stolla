/**
 * Typed frontend taxonomy for transaction failures.
 */
export const TRANSACTION_ERROR_CATEGORIES = [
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
] as const;

export type TransactionErrorCategory =
  (typeof TRANSACTION_ERROR_CATEGORIES)[number];

export type TransactionErrorCatalogEntry = {
  title: string;
  body: string;
  cta: string;
  retryable: boolean;
};

export type MappedTransactionError = {
  category: TransactionErrorCategory;
  /** Short plain-language heading. */
  title: string;
  /** Plain-language explanation. */
  body: string;
  /** Suggested next action for the user. */
  cta: string;
  /** Concise user-facing message (mirrors body for backwards compatibility). */
  message: string;
  /** Whether the user should retry the same action. */
  retryable: boolean;
  /** Technical detail for diagnostics (never render directly). */
  diagnostic: string | null;
};

export const TRANSACTION_ERROR_CATALOG: Record<
  TransactionErrorCategory,
  TransactionErrorCatalogEntry
> = {
  wallet_rejected: {
    title: "Wallet request declined",
    body: "You rejected the wallet request. Approve the next prompt to continue.",
    cta: "Try again and approve in your wallet",
    retryable: true,
  },
  wallet_unavailable: {
    title: "Wallet not available",
    body: "No wallet is available. Connect or unlock your Stellar wallet, then try again.",
    cta: "Connect or unlock your wallet",
    retryable: true,
  },
  simulation_failed: {
    title: "Simulation failed",
    body: "The transaction could not be simulated. Check your inputs and account state, then retry.",
    cta: "Review inputs and retry",
    retryable: true,
  },
  rpc_unavailable: {
    title: "Network temporarily unreachable",
    body: "The Stellar network is temporarily unreachable. Wait a moment and try again.",
    cta: "Wait a moment and retry",
    retryable: true,
  },
  send_failed: {
    title: "Submission failed",
    body: "The transaction could not be submitted. Check your connection and retry.",
    cta: "Check connection and retry",
    retryable: true,
  },
  confirmation_timeout: {
    title: "Confirmation timed out",
    body: "Confirmation timed out. The transaction may still be pending. Check an explorer before retrying.",
    cta: "Check Stellar Explorer before retrying",
    retryable: false,
  },
  still_pending: {
    title: "Transaction still pending",
    body: "The transaction is still pending on the network. Check your wallet or explorer before submitting again.",
    cta: "Check wallet or explorer",
    retryable: false,
  },
  contract_error: {
    title: "Contract rejected operation",
    body: "The contract rejected this operation. Review the requirements and try a different action.",
    cta: "Review contract requirements",
    retryable: false,
  },
  pin_error: {
    title: "Metadata upload failed",
    body: "Could not pin metadata to IPFS. Check your attachment or IPFS configuration and try again.",
    cta: "Check metadata and retry upload",
    retryable: true,
  },
  config_error: {
    title: "Configuration error",
    body: "This action is missing required network or contract configuration. Contact the community or app administrator.",
    cta: "Verify environment and contract settings",
    retryable: false,
  },
  unknown: {
    title: "Unexpected transaction error",
    body: "Something went wrong while processing the transaction. Please try again.",
    cta: "Retry or inspect technical details",
    retryable: true,
  },
};

function asDiagnostic(error: unknown): string | null {
  if (error instanceof Error) {
    const text = error.message?.trim();
    return text ? text.slice(0, 500) : error.name || null;
  }
  if (typeof error === "string") {
    const text = error.trim();
    return text ? text.slice(0, 500) : null;
  }
  return null;
}

function lowerText(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name} ${error.message}`.toLowerCase();
  }
  if (typeof error === "string") return error.toLowerCase();
  return "";
}

function classify(error: unknown): TransactionErrorCategory {
  const text = lowerText(error);

  if (
    text.includes("user rejected") ||
    text.includes("user declined") ||
    text.includes("rejected the request") ||
    text.includes("user cancelled") ||
    text.includes("user canceled") ||
    (text.includes("denied") && text.includes("user"))
  ) {
    return "wallet_rejected";
  }

  if (
    text.includes("no wallet") ||
    text.includes("wallet not found") ||
    text.includes("wallet unavailable") ||
    text.includes("wallet is not connected") ||
    (text.includes("freighter") && text.includes("not installed"))
  ) {
    return "wallet_unavailable";
  }

  if (
    text.includes("still pending") ||
    text.includes("transactionstillpending") ||
    (text.includes("pending") && text.includes("waited"))
  ) {
    return "still_pending";
  }

  if (
    text.includes("timed out") ||
    text.includes("timeout") ||
    text.includes("confirmation timeout")
  ) {
    return "confirmation_timeout";
  }

  if (
    text.includes("failed to fetch") ||
    text.includes("networkerror") ||
    text.includes("network request failed") ||
    text.includes("econnrefused") ||
    text.includes("enotfound") ||
    (text.includes("rpc") &&
      (text.includes("unavailable") || text.includes("unreachable")))
  ) {
    return "rpc_unavailable";
  }

  if (text.includes("simulation") || text.includes("simulate")) {
    return "simulation_failed";
  }

  if (
    text.includes("alreadyvoted") ||
    text.includes("already voted") ||
    text.includes("#5016") ||
    text.includes("error 5016") ||
    text.includes("hosterror") ||
    text.includes("traphost") ||
    (text.includes("contract") && text.includes("error")) ||
    text.includes("insufficient")
  ) {
    return "contract_error";
  }

  if (
    text.includes("send failed") ||
    text.includes("sendtransaction") ||
    text.includes("submission failed") ||
    text.includes("failed to send")
  ) {
    return "send_failed";
  }

  if (
    text.includes("not configured") ||
    text.includes("missing env") ||
    text.includes("pinata_jwt") ||
    text.includes("contract address") ||
    text.includes("invalid network config")
  ) {
    return "config_error";
  }

  if (
    text.includes("pinata") ||
    text.includes("ipfs") ||
    text.includes("pin failed")
  ) {
    return "pin_error";
  }

  if (
    text.includes("rejected") ||
    text.includes("cancelled") ||
    text.includes("canceled")
  ) {
    return "wallet_rejected";
  }

  return "unknown";
}

export function getErrorCatalogEntry(
  category: TransactionErrorCategory,
): TransactionErrorCatalogEntry {
  return TRANSACTION_ERROR_CATALOG[category] ?? TRANSACTION_ERROR_CATALOG.unknown;
}

/**
 * Map an unknown transaction failure into a safe, actionable catalog entry.
 */
export function mapTransactionError(error: unknown): MappedTransactionError {
  const category = classify(error);
  const entry = getErrorCatalogEntry(category);
  return {
    category,
    title: entry.title,
    body: entry.body,
    cta: entry.cta,
    message: entry.body,
    retryable: entry.retryable,
    diagnostic: asDiagnostic(error),
  };
}
