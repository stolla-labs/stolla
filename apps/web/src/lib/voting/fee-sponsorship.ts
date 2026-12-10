import { StrKey } from "@stellar/stellar-sdk";
import { mainnetWritesAllowed } from "@/lib/network";
import { activeCapabilities, activeNetwork } from "@/lib/stellar";
import { mapTransactionError } from "@/lib/transactionErrors";

export type FirstVoteSponsorAction = "cast_vote" | "delegate";

export interface FirstVoteSponsorConfig {
  enabled: boolean;
  sponsorLabel: string;
  sponsorAddress: string | null;
  privilegedWritesAvailable: boolean;
  maxSponsoredPerDay: number;
}

export type SponsorshipEligibility =
  | {
      eligible: true;
      sponsorLabel: string;
      sponsorAddress: string;
      remainingAllowance: 1;
    }
  | {
      eligible: false;
      fallbackToNormalFee: boolean;
      reason:
        | "disabled"
        | "mainnet_writes_blocked"
        | "missing_sponsor_config"
        | "already_sponsored"
        | "exhausted"
        | "invalid_voter";
    };

export interface SponsorQuotaStore {
  hasUsedFirstVote(communityId: string, voterAddress: string): boolean;
  markFirstVoteUsed(communityId: string, voterAddress: string): void;
  getBudgetRemaining(): number;
  decrementBudget(): void;
}

export class InMemorySponsorQuotaStore implements SponsorQuotaStore {
  private readonly usedKeys = new Set<string>();
  private budgetRemaining: number;

  constructor(initialBudget = 100) {
    this.budgetRemaining = initialBudget;
  }

  private key(communityId: string, voterAddress: string): string {
    return `${communityId.trim()}::${voterAddress.trim()}`;
  }

  hasUsedFirstVote(communityId: string, voterAddress: string): boolean {
    return this.usedKeys.has(this.key(communityId, voterAddress));
  }

  markFirstVoteUsed(communityId: string, voterAddress: string): void {
    this.usedKeys.add(this.key(communityId, voterAddress));
  }

  getBudgetRemaining(): number {
    return this.budgetRemaining;
  }

  decrementBudget(): void {
    if (this.budgetRemaining > 0) {
      this.budgetRemaining -= 1;
    }
  }
}

export const defaultSponsorQuotaStore = new InMemorySponsorQuotaStore(100);

export function resolveFirstVoteSponsorConfig(
  env: Record<string, string | undefined> = process.env,
): FirstVoteSponsorConfig {
  const enabled = env.NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ENABLED === "true";
  const rawAddress = env.NEXT_PUBLIC_FIRST_VOTE_SPONSOR_ADDRESS?.trim() || null;
  const sponsorAddress =
    rawAddress && StrKey.isValidEd25519PublicKey(rawAddress) ? rawAddress : null;
  const sponsorLabel =
    env.NEXT_PUBLIC_FIRST_VOTE_SPONSOR_LABEL?.trim() || "Community Sponsor";

  const rawMax = Number.parseInt(
    env.NEXT_PUBLIC_FIRST_VOTE_SPONSOR_DAILY_CAP ?? "100",
    10,
  );
  const maxSponsoredPerDay =
    Number.isFinite(rawMax) && rawMax >= 0 ? rawMax : 100;

  const privilegedWritesAvailable =
    env === process.env
      ? activeCapabilities.privilegedWrites.available
      : mainnetWritesAllowed(activeNetwork.id, env);

  return {
    enabled,
    sponsorLabel,
    sponsorAddress,
    privilegedWritesAvailable,
    maxSponsoredPerDay,
  };
}

export function evaluateFirstVoteSponsorship(params: {
  config: FirstVoteSponsorConfig;
  communityId: string;
  voterAddress: string | null | undefined;
  store?: SponsorQuotaStore;
}): SponsorshipEligibility {
  const { config, communityId, voterAddress, store = defaultSponsorQuotaStore } = params;

  if (!config.privilegedWritesAvailable) {
    return {
      eligible: false,
      fallbackToNormalFee: false,
      reason: "mainnet_writes_blocked",
    };
  }

  if (!config.enabled) {
    return {
      eligible: false,
      fallbackToNormalFee: true,
      reason: "disabled",
    };
  }

  if (!config.sponsorAddress) {
    return {
      eligible: false,
      fallbackToNormalFee: true,
      reason: "missing_sponsor_config",
    };
  }

  if (!voterAddress || !StrKey.isValidEd25519PublicKey(voterAddress)) {
    return {
      eligible: false,
      fallbackToNormalFee: true,
      reason: "invalid_voter",
    };
  }

  if (store.hasUsedFirstVote(communityId, voterAddress)) {
    return {
      eligible: false,
      fallbackToNormalFee: true,
      reason: "already_sponsored",
    };
  }

  if (store.getBudgetRemaining() <= 0 || config.maxSponsoredPerDay <= 0) {
    return {
      eligible: false,
      fallbackToNormalFee: true,
      reason: "exhausted",
    };
  }

  return {
    eligible: true,
    sponsorLabel: config.sponsorLabel,
    sponsorAddress: config.sponsorAddress,
    remainingAllowance: 1,
  };
}

export class SponsorExhaustedError extends Error {
  constructor(message = "Fee sponsor budget is exhausted") {
    super(message);
    this.name = "SponsorExhaustedError";
  }
}

export interface ExecuteFirstVoteParams<T> {
  config: FirstVoteSponsorConfig;
  communityId: string;
  voterAddress: string;
  store?: SponsorQuotaStore;
  runSponsoredTx: (sponsorAddress: string) => Promise<T>;
  runNormalTx: () => Promise<T>;
}

export interface ExecuteFirstVoteResult<T> {
  result: T;
  sponsored: boolean;
  fallbackReason?: string;
}

/**
 * Submit a member's first vote in a community through the fee sponsor when
 * configured and funded, falling back to normal signing if disabled or exhausted,
 * while never hiding wallet rejections or consuming allowance on rejected txs.
 */
export async function executeWithFirstVoteSponsorship<T>(
  params: ExecuteFirstVoteParams<T>,
): Promise<ExecuteFirstVoteResult<T>> {
  const {
    config,
    communityId,
    voterAddress,
    store = defaultSponsorQuotaStore,
    runSponsoredTx,
    runNormalTx,
  } = params;

  const eligibility = evaluateFirstVoteSponsorship({
    config,
    communityId,
    voterAddress,
    store,
  });

  if (!eligibility.eligible) {
    if (!eligibility.fallbackToNormalFee && eligibility.reason === "mainnet_writes_blocked") {
      throw new Error("Mainnet writes are blocked by network write gate.");
    }
    const result = await runNormalTx();
    return {
      result,
      sponsored: false,
      fallbackReason: eligibility.reason,
    };
  }

  try {
    const result = await runSponsoredTx(eligibility.sponsorAddress);
    store.markFirstVoteUsed(communityId, voterAddress);
    store.decrementBudget();
    return {
      result,
      sponsored: true,
    };
  } catch (error) {
    const mapped = mapTransactionError(error);
    if (mapped.category === "wallet_rejected") {
      // Never auto-fallback or consume allowance when the user declined signing.
      throw error;
    }

    if (
      error instanceof SponsorExhaustedError ||
      (error instanceof Error &&
        /exhausted|sponsor_disabled|insufficient_balance/i.test(error.message))
    ) {
      const result = await runNormalTx();
      return {
        result,
        sponsored: false,
        fallbackReason: "exhausted",
      };
    }

    throw error;
  }
}
