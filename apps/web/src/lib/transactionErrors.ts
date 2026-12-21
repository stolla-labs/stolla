/**
 * Central catalog for transaction, simulation, send, and pin failures.
 *
 * Look up copy by `code` (`title` / `body` / `cta`). Call sites should render
 * `message` (the body) and never the raw SDK/RPC string. Unknown failures keep
 * a truncated diagnostic for a collapsible detail control.
 */
import { IpfsPinError } from "@/lib/ipfs/pin";
import { mapProposeError } from "@/lib/proposals/proposeErrors";

export const TRANSACTION_ERROR_CATEGORIES = [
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
  /** Catalog key; same value as `category`. */
  code: TransactionErrorCategory;
  title: string;
  /** User-facing explanation. Never the raw SDK/RPC string. */
  body: string;
  cta: string;
  /** Alias of `body` for existing lifecycle call sites. */
  message: string;
  retryable: boolean;
  /** Technical detail for diagnostics. Render only inside a collapsible control. */
  diagnostic: string | null;
  /** Unknown failures expose the diagnostic behind a disclosure. */
  showDetail: boolean;
};

export const TRANSACTION_ERROR_CATALOG: Record<
  TransactionErrorCategory,
  TransactionErrorCatalogEntry
> = {
  wallet_rejected: {
    title: "Wallet request declined",
    body: "You rejected the wallet request. Approve the next prompt to continue.",
    cta: "Approve the wallet prompt and try again.",
    retryable: true,
  },
  wallet_unavailable: {
    title: "Wallet unavailable",
    body: "No wallet is available. Connect or unlock your Stellar wallet, then try again.",
    cta: "Connect or unlock your wallet.",
    retryable: true,
  },
  simulation_failed: {
    title: "Simulation failed",
    body: "The transaction could not be simulated. Check your inputs and account state, then retry.",
    cta: "Review the form and retry simulation.",
    retryable: true,
  },
  rpc_unavailable: {
    title: "Network unreachable",
    body: "The Stellar network is temporarily unreachable. Wait a moment and try again.",
    cta: "Wait a moment and retry.",
    retryable: true,
  },
  send_failed: {
    title: "Submission failed",
    body: "The transaction could not be submitted. Check your connection and retry.",
    cta: "Check your connection and retry.",
    retryable: true,
  },
  confirmation_timeout: {
    title: "Confirmation timed out",
    body: "Confirmation timed out. The transaction may still be pending—check an explorer before retrying.",
    cta: "Check an explorer before submitting again.",
    retryable: false,
  },
  still_pending: {
    title: "Still pending",
    body: "The transaction is still pending on the network. Check your wallet or explorer before submitting again.",
    cta: "Wait for confirmation or check an explorer.",
    retryable: false,
  },
  already_voted: {
    title: "Already voted",
    body: "You have already voted on this proposal.",
    cta: "Review the recorded vote instead of submitting again.",
    retryable: false,
  },
  contract_error: {
    title: "Contract rejected the operation",
    body: "The contract rejected this operation. Review the requirements and try a different action.",
    cta: "Review the requirements before trying a different action.",
    retryable: false,
  },
  pin_config: {
    title: "Pinning is not configured",
    body: "IPFS pinning is not configured on this server. Set PINATA_JWT before creating communities or minting. Retrying will not help until the server is configured.",
    cta: "Ask an operator to set PINATA_JWT, then retry.",
    retryable: false,
  },
  pin_validation: {
    title: "Upload rejected",
    body: "The file or metadata did not pass upload checks. Fix the highlighted fields and retry.",
    cta: "Fix the file or fields, then retry.",
    retryable: true,
  },
  pin_failed: {
    title: "Pinning failed",
    body: "Metadata could not be pinned to IPFS. Your draft is preserved.",
    cta: "Retry the upload.",
    retryable: true,
  },
  unknown: {
    title: "Something went wrong",
    body: "Something went wrong while processing the transaction. Please try again.",
    cta: "Retry, or expand the technical detail if you need to report the failure.",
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

function isPinConfigText(text: string): boolean {
  return (
    text.includes("pinata_jwt") ||
    text.includes("pinning is not configured") ||
    (text.includes("ipfs") && text.includes("not configured")) ||
    (text.includes("pinata") && text.includes("not configured"))
  );
}

function isPinFailureText(text: string): boolean {
  return (
    text.includes("pinata") ||
    text.includes("ipfs pin") ||
    text.includes("pin request") ||
    text.includes("pinning failed") ||
    text.includes("metadata upload failed")
  );
}

function classifyPinError(error: unknown): TransactionErrorCategory | null {
  if (error instanceof IpfsPinError) {
    if (error.kind === "config") return "pin_config";
    if (error.kind === "validation") return "pin_validation";
    return "pin_failed";
  }

  const text = lowerText(error);
  if (isPinConfigText(text)) return "pin_config";
  if (
    text.includes("upload") &&
    (text.includes("mime") || text.includes("at most") || text.includes("too large"))
  ) {
    return "pin_validation";
  }
  if (isPinFailureText(text)) return "pin_failed";
  return null;
}

function classify(error: unknown): TransactionErrorCategory {
  const pinCategory = classifyPinError(error);
  if (pinCategory) return pinCategory;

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
    text.includes("alreadyvoted") ||
    text.includes("already voted") ||
    text.includes("#5016") ||
    text.includes("error 5016")
  ) {
    return "already_voted";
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
    text.includes("send failed") ||
    text.includes("sendtransaction") ||
    text.includes("submission failed") ||
    text.includes("failed to send") ||
    text.includes("tx_insufficient_fee") ||
    text.includes("txinsufficientfee") ||
    text.includes("tx_failed") ||
    text.includes("txfailed")
  ) {
    return "send_failed";
  }

  if (
    text.includes("hosterror") ||
    text.includes("traphost") ||
    text.includes("invoke_host_function") ||
    text.includes("host function") ||
    (text.includes("contract") && text.includes("error")) ||
    text.includes("insufficient")
  ) {
    return "contract_error";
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

function catalogMessage(
  category: TransactionErrorCategory,
  error: unknown,
): string {
  const entry = TRANSACTION_ERROR_CATALOG[category];
  if (
    error instanceof IpfsPinError &&
    (category === "pin_config" ||
      category === "pin_validation" ||
      category === "pin_failed")
  ) {
    const pinText = error.message.trim();
    if (category === "pin_config") {
      return pinText
        ? `${pinText} Retrying will not help until the server is configured.`
        : entry.body;
    }
    return pinText || entry.body;
  }
  return entry.body;
}

function fromCatalog(
  category: TransactionErrorCategory,
  error: unknown,
  overrides?: Partial<
    Pick<MappedTransactionError, "message" | "body" | "retryable" | "showDetail">
  >,
): MappedTransactionError {
  const copy = TRANSACTION_ERROR_CATALOG[category];
  const message = overrides?.message ?? catalogMessage(category, error);
  const retryable =
    overrides?.retryable ??
    (error instanceof IpfsPinError ? error.retryable : copy.retryable);
  return {
    category,
    code: category,
    title: copy.title,
    body: overrides?.body ?? message,
    cta: copy.cta,
    message,
    retryable,
    diagnostic: asDiagnostic(error),
    showDetail:
      overrides?.showDetail ??
      (category === "unknown" && asDiagnostic(error) !== null),
  };
}

/**
 * Map an unknown transaction or pin failure into catalog copy.
 */
export function mapTransactionError(
  error: unknown,
  context?: "governor_propose",
): MappedTransactionError {
  const category = classify(error);
  if (category === "wallet_rejected" || category === "wallet_unavailable") {
    return fromCatalog(category, error);
  }

  // Prefer plain-language Governor propose guidance (threshold, duplicate, auth).
  const proposeMapped = mapProposeError(error);
  if (proposeMapped) {
    const proposeCategory: TransactionErrorCategory =
      proposeMapped.kind === "simulation_auth"
        ? "simulation_failed"
        : "contract_error";
    return fromCatalog(proposeCategory, error, {
      message: proposeMapped.message,
      body: proposeMapped.message,
      retryable: proposeMapped.retryable,
      showDetail: false,
    });
  }

  // Remaining Governor binding codes (5003–5004, 5021) for propose context.
  // Match a complete code token so unrelated error numbers are never mistaken.
  const text = lowerText(error);
  const proposalErrors: Record<string, string> = {
    "5003": "Add at least one proposal action before continuing.",
    "5004": "Proposal targets, functions, and arguments must have matching lengths.",
    "5021": "The proposal description is too long. Shorten the draft and retry.",
  };
  const code = text.match(/(?:#|\berror\s*[:(]?\s*)(5003|5004|5021)\b/)?.[1];
  const named = Object.entries({
    emptyproposal: "5003",
    invalidproposallength: "5004",
    descriptiontoolong: "5021",
  }).find(([name]) => text.includes(name))?.[1];
  const proposalMessage =
    context === "governor_propose"
      ? proposalErrors[code ?? named ?? ""]
      : undefined;
  if (proposalMessage) {
    return fromCatalog("contract_error", error, {
      message: proposalMessage,
      body: proposalMessage,
      retryable: false,
      showDetail: false,
    });
  }

  const copy = TRANSACTION_ERROR_CATALOG[category];
  const message = catalogMessage(category, error);
  const retryable =
    error instanceof IpfsPinError ? error.retryable : copy.retryable;
  return {
    category,
    code: category,
    title: copy.title,
    body: message,
    cta: copy.cta,
    message,
    retryable,
    diagnostic: asDiagnostic(error),
    showDetail: category === "unknown" && asDiagnostic(error) !== null,
  };
}

/** Map a pin/upload failure. Config errors stay distinct from wallet rejection. */
export function mapPinError(error: unknown): MappedTransactionError {
  return mapTransactionError(error);
}

/** Safe user-facing body for a transaction or pin failure. */
export function transactionErrorMessage(error: unknown): string {
  return mapTransactionError(error).message;
}
