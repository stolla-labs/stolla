import { mapTransactionError } from "@/lib/transactionErrors";

export const PROPOSE_COOLDOWN_MS = 5000;

export type ProposeGuidance = {
  code:
    | "insufficient_threshold"
    | "duplicate_proposal"
    | "simulation_auth"
    | "transaction_error";
  message: string;
};

/**
 * Map Governor propose rejections and simulation errors into plain-language guidance.
 */
export function mapProposeError(error: unknown): ProposeGuidance {
  const raw =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  const lower = raw.toLowerCase();

  if (
    lower.includes("threshold") ||
    lower.includes("voting power") ||
    lower.includes("votes") ||
    lower.includes("#5001") ||
    lower.includes("insufficient_votes")
  ) {
    return {
      code: "insufficient_threshold",
      message:
        "Your account does not meet the proposal threshold. You need enough voting power or delegated tokens before creating a proposal.",
    };
  }

  if (
    lower.includes("duplicate") ||
    lower.includes("already exists") ||
    lower.includes("proposalexists") ||
    lower.includes("#5002")
  ) {
    return {
      code: "duplicate_proposal",
      message:
        "A proposal with these exact actions and description already exists. Adjust the title or actions before submitting again.",
    };
  }

  if (
    lower.includes("require_auth") ||
    lower.includes("unauthorized") ||
    lower.includes("invalid auth") ||
    (lower.includes("simulation") && lower.includes("auth"))
  ) {
    return {
      code: "simulation_auth",
      message:
        "Simulation authorization failed for the proposer account. Reconnect your wallet and confirm you are signing with the proposer address.",
    };
  }

  return {
    code: "transaction_error",
    message: mapTransactionError(error).message,
  };
}
