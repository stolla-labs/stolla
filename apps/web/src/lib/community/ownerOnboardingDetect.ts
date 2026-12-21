/**
 * Best-effort on-chain and local reads for the owner onboarding checklist.
 * Failures leave the affected step unchecked instead of blocking the UI.
 */

import { createReadOnlyNftClient, getStoredProposalIdsFor } from "@/lib/contracts";
import {
  deriveOwnerOnboardingProgress,
  readOwnerOnboardingState,
  type OwnerOnboardingProgress,
} from "@/lib/community/ownerOnboarding";

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return Number.isFinite(asNumber) ? asNumber : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

export async function detectOwnerOnboardingProgress(input: {
  communityId: string;
  walletAddress: string;
  nftContract: string;
  governorContract: string;
}): Promise<OwnerOnboardingProgress> {
  const stored = readOwnerOnboardingState(input.communityId, input.walletAddress);
  let totalSupply: number | null = null;
  let ownerDelegate: string | null = null;
  let ownerVotes: number | null = null;
  let storedProposalCount: number | null = null;

  try {
    storedProposalCount = getStoredProposalIdsFor(input.governorContract).length;
  } catch {
    storedProposalCount = null;
  }

  try {
    const nft = createReadOnlyNftClient(input.nftContract);
    const [supplyTx, delegateTx, votesTx] = await Promise.all([
      typeof nft.get_total_supply === "function"
        ? nft.get_total_supply().catch(() => null)
        : Promise.resolve(null),
      typeof nft.get_delegate === "function"
        ? nft.get_delegate({ account: input.walletAddress }).catch(() => null)
        : Promise.resolve(null),
      typeof nft.get_votes === "function"
        ? nft.get_votes({ account: input.walletAddress }).catch(() => null)
        : Promise.resolve(null),
    ]);
    totalSupply = toFiniteNumber(supplyTx?.result);
    const delegateResult = delegateTx?.result;
    ownerDelegate =
      typeof delegateResult === "string" && delegateResult.trim()
        ? delegateResult
        : null;
    ownerVotes = toFiniteNumber(votesTx?.result);
  } catch {
    totalSupply = null;
    ownerDelegate = null;
    ownerVotes = null;
  }

  return deriveOwnerOnboardingProgress({
    totalSupply,
    shareCompleted: stored.shareCompleted,
    storedProposalCount,
    ownerDelegate,
    ownerVotes,
  });
}
