import { mapTransactionError } from "@/lib/transactionErrors";

export type CommunityDeploymentErrorKind =
  | "configuration"
  | "network"
  | "simulation"
  | "wallet_rejection"
  | "wallet"
  | "rpc"
  | "contract"
  | "submission"
  | "unknown";

export class CommunityDeploymentError extends Error {
  constructor(
    public readonly kind: CommunityDeploymentErrorKind,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "CommunityDeploymentError";
  }
}

export function toCommunityDeploymentError(
  error: unknown,
  fallbackKind: CommunityDeploymentErrorKind,
): CommunityDeploymentError {
  if (error instanceof CommunityDeploymentError) return error;

  const mapped = mapTransactionError(error);
  const lower = (mapped.diagnostic ?? "").toLowerCase();

  if (mapped.category === "wallet_rejected") {
    return new CommunityDeploymentError(
      "wallet_rejection",
      mapped.message,
      error,
    );
  }

  if (lower.includes("network") && lower.includes("passphrase")) {
    return new CommunityDeploymentError(
      "network",
      "Wallet network does not match the configured Stellar network.",
      error,
    );
  }

  if (mapped.category === "simulation_failed") {
    return new CommunityDeploymentError(
      "simulation",
      mapped.message,
      error,
    );
  }

  if (mapped.category === "rpc_unavailable") {
    return new CommunityDeploymentError("rpc", mapped.message, error);
  }

  if (mapped.category === "contract_error" || mapped.category === "already_voted") {
    return new CommunityDeploymentError(
      "contract",
      mapped.message,
      error,
    );
  }

  if (mapped.category === "wallet_unavailable") {
    return new CommunityDeploymentError("wallet", mapped.message, error);
  }

  return new CommunityDeploymentError(
    fallbackKind,
    mapped.message,
    error,
  );
}
