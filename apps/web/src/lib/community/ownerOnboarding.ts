/**
 * Owner first-run checklist persistence (issue #400).
 *
 * Dismissal and locally observed share-link completion live in localStorage,
 * keyed by community id and the connected wallet. Switching wallets or
 * communities never inherits another owner's checklist state. Clearing the
 * key, or restoring from community settings, brings the checklist back.
 */

import { canEditCommunitySettings } from "@/lib/community/settings";

export const OWNER_ONBOARDING_STORAGE_PREFIX = "stolla:owner-onboarding:v1:";

export const OWNER_ONBOARDING_SHARE_EVENT = "stolla:owner-onboarding-share";

export type OwnerOnboardingStepId =
  | "mintMembers"
  | "shareLink"
  | "firstProposal"
  | "verifyDelegation";

export type OwnerOnboardingStep = {
  id: OwnerOnboardingStepId;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
};

export type OwnerOnboardingProgress = Record<OwnerOnboardingStepId, boolean>;

export type OwnerOnboardingState = {
  version: 1;
  dismissed: boolean;
  shareCompleted: boolean;
};

export const EMPTY_OWNER_ONBOARDING_PROGRESS: OwnerOnboardingProgress = {
  mintMembers: false,
  shareLink: false,
  firstProposal: false,
  verifyDelegation: false,
};

export const EMPTY_OWNER_ONBOARDING_STATE: OwnerOnboardingState = {
  version: 1,
  dismissed: false,
  shareCompleted: false,
};

export function isCommunityOwner(
  viewer: string | null | undefined,
  owner: string | null | undefined,
): boolean {
  return canEditCommunitySettings(viewer, owner);
}

export function ownerOnboardingStorageKey(
  communityId: string,
  walletAddress: string,
): string {
  return `${OWNER_ONBOARDING_STORAGE_PREFIX}${communityId.trim()}:${walletAddress.trim()}`;
}

function isOwnerOnboardingState(value: unknown): value is OwnerOnboardingState {
  if (!value || typeof value !== "object") return false;
  const state = value as OwnerOnboardingState;
  return (
    state.version === 1 &&
    typeof state.dismissed === "boolean" &&
    typeof state.shareCompleted === "boolean"
  );
}

function readStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readOwnerOnboardingState(
  communityId: string,
  walletAddress: string,
): OwnerOnboardingState {
  const storage = readStorage();
  if (!storage || !communityId.trim() || !walletAddress.trim()) {
    return { ...EMPTY_OWNER_ONBOARDING_STATE };
  }
  try {
    const raw = storage.getItem(ownerOnboardingStorageKey(communityId, walletAddress));
    if (!raw) return { ...EMPTY_OWNER_ONBOARDING_STATE };
    const parsed: unknown = JSON.parse(raw);
    if (!isOwnerOnboardingState(parsed)) return { ...EMPTY_OWNER_ONBOARDING_STATE };
    return parsed;
  } catch {
    return { ...EMPTY_OWNER_ONBOARDING_STATE };
  }
}

export function writeOwnerOnboardingState(
  communityId: string,
  walletAddress: string,
  state: OwnerOnboardingState,
): void {
  const storage = readStorage();
  if (!storage || !communityId.trim() || !walletAddress.trim()) return;
  storage.setItem(
    ownerOnboardingStorageKey(communityId, walletAddress),
    JSON.stringify(state),
  );
}

export function dismissOwnerOnboarding(
  communityId: string,
  walletAddress: string,
): OwnerOnboardingState {
  const next = {
    ...readOwnerOnboardingState(communityId, walletAddress),
    dismissed: true,
  };
  writeOwnerOnboardingState(communityId, walletAddress, next);
  return next;
}

export function restoreOwnerOnboarding(
  communityId: string,
  walletAddress: string,
): OwnerOnboardingState {
  const next = {
    ...readOwnerOnboardingState(communityId, walletAddress),
    dismissed: false,
  };
  writeOwnerOnboardingState(communityId, walletAddress, next);
  return next;
}

/** Removes the stored record so a later visit behaves like a first run. */
export function clearOwnerOnboardingState(
  communityId: string,
  walletAddress: string,
): void {
  const storage = readStorage();
  if (!storage || !communityId.trim() || !walletAddress.trim()) return;
  storage.removeItem(ownerOnboardingStorageKey(communityId, walletAddress));
}

export function markOwnerOnboardingShareCompleted(
  communityId: string,
  walletAddress: string,
): OwnerOnboardingState {
  const next = {
    ...readOwnerOnboardingState(communityId, walletAddress),
    shareCompleted: true,
  };
  writeOwnerOnboardingState(communityId, walletAddress, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(OWNER_ONBOARDING_SHARE_EVENT, {
        detail: { communityId, walletAddress },
      }),
    );
  }
  return next;
}

export function buildOwnerOnboardingSteps(
  communityId: string,
): OwnerOnboardingStep[] {
  const encodedId = encodeURIComponent(communityId);
  return [
    {
      id: "mintMembers",
      title: "Mint members",
      description: "Mint membership NFTs so people can participate in this community.",
      href: `/community?community=${encodedId}#mint-members`,
      actionLabel: "Open mint form",
    },
    {
      id: "shareLink",
      title: "Share invite link",
      description: "Copy the community invite link and send it to prospective members.",
      href: `#share-invite-link`,
      actionLabel: "Jump to invite link",
    },
    {
      id: "firstProposal",
      title: "Create first proposal",
      description: "Open this community's proposal list and create the first proposal.",
      href: `/communities/${encodedId}/proposals#create-proposal`,
      actionLabel: "Open proposals",
    },
    {
      id: "verifyDelegation",
      title: "Verify delegation",
      description: "Confirm membership voting power is delegated before governance starts.",
      href: `/community?community=${encodedId}#verify-delegation`,
      actionLabel: "Check delegation",
    },
  ];
}

export function deriveOwnerOnboardingProgress(input: {
  totalSupply: number | null;
  shareCompleted: boolean;
  storedProposalCount: number | null;
  ownerDelegate: string | null;
  ownerVotes: number | null;
}): OwnerOnboardingProgress {
  const votes = input.ownerVotes;
  return {
    mintMembers: typeof input.totalSupply === "number" && input.totalSupply > 0,
    shareLink: input.shareCompleted,
    firstProposal:
      typeof input.storedProposalCount === "number" && input.storedProposalCount > 0,
    verifyDelegation:
      Boolean(input.ownerDelegate?.trim()) ||
      (typeof votes === "number" && votes > 0),
  };
}
