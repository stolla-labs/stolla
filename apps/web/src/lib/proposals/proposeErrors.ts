/**
 * Plain-language mapping for common Governor propose rejections.
 *
 * Matching uses contract codes, enum names, and simulation-auth phrases so
 * creators see voting-power / duplicate / authorization guidance instead of
 * raw HostError text.
 */

export type ProposeErrorKind = "threshold" | "duplicate" | "simulation_auth";

export type MappedProposeError = {
  kind: ProposeErrorKind;
  message: string;
  retryable: boolean;
};

export const PROPOSE_ERROR_COPY: Record<ProposeErrorKind, string> = {
  threshold:
    "You do not have enough voting power to create a proposal. Delegate membership NFTs to this wallet so your delegated voting power meets the Governor proposal threshold, then try again.",
  duplicate:
    "A proposal with these details already exists. Change the title, summary, or body so the Governor can treat it as a new proposal.",
  simulation_auth:
    "The Governor could not authorize this proposal. Connect the proposing wallet, approve the signature, and confirm this account is allowed to propose.",
};

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name} ${error.message}`;
  }
  if (typeof error === "string") return error;
  return "";
}

function isWalletRejection(text: string): boolean {
  return (
    text.includes("user rejected") ||
    text.includes("user declined") ||
    text.includes("rejected the request") ||
    text.includes("user cancelled") ||
    text.includes("user canceled") ||
    (text.includes("denied") && text.includes("user"))
  );
}

function matchesThreshold(text: string): boolean {
  return (
    text.includes("#5002") ||
    text.includes("error 5002") ||
    text.includes("insufficientproposervotes") ||
    text.includes("insufficient proposer") ||
    text.includes("proposal threshold") ||
    text.includes("insufficient voting power") ||
    text.includes("not enough voting power")
  );
}

function matchesDuplicate(text: string): boolean {
  return (
    text.includes("#5001") ||
    text.includes("error 5001") ||
    text.includes("proposalalreadyexists") ||
    text.includes("proposal already exists")
  );
}

function matchesSimulationAuth(text: string): boolean {
  if (text.includes("require_auth") || text.includes("require auth")) {
    return true;
  }
  if (text.includes("error(auth") || text.includes("error (auth")) {
    return true;
  }
  const mentionsAuth =
    /\bauth\b/.test(text) ||
    text.includes("unauthorized") ||
    text.includes("not authorized") ||
    text.includes("authorization");
  const mentionsSimulation =
    text.includes("simulation") || text.includes("simulate");
  // Require a simulation signal so generic contract "Unauthorized" stays catalog copy.
  return mentionsAuth && mentionsSimulation;
}

/**
 * Map a propose simulation or contract rejection to creator-facing copy.
 * Returns null when the failure is not a known Governor propose condition.
 */
export function mapProposeError(error: unknown): MappedProposeError | null {
  const text = errorText(error).toLowerCase();
  if (!text || isWalletRejection(text)) return null;

  if (matchesThreshold(text)) {
    return {
      kind: "threshold",
      message: PROPOSE_ERROR_COPY.threshold,
      retryable: false,
    };
  }

  if (matchesDuplicate(text)) {
    return {
      kind: "duplicate",
      message: PROPOSE_ERROR_COPY.duplicate,
      retryable: false,
    };
  }

  if (matchesSimulationAuth(text)) {
    return {
      kind: "simulation_auth",
      message: PROPOSE_ERROR_COPY.simulation_auth,
      retryable: true,
    };
  }

  return null;
}
