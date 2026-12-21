import { beforeEach, describe, expect, it } from "vitest";
import {
  buildOwnerOnboardingSteps,
  clearOwnerOnboardingState,
  deriveOwnerOnboardingProgress,
  dismissOwnerOnboarding,
  isCommunityOwner,
  markOwnerOnboardingShareCompleted,
  ownerOnboardingStorageKey,
  readOwnerOnboardingState,
  restoreOwnerOnboarding,
} from "./ownerOnboarding";

const COMMUNITY_A = "aa".repeat(32);
const COMMUNITY_B = "bb".repeat(32);
const OWNER = "GOWNER";
const OTHER = "GOTHER";

describe("owner onboarding persistence", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("treats only the matching owner wallet as the community owner", () => {
    expect(isCommunityOwner(OWNER, OWNER)).toBe(true);
    expect(isCommunityOwner(OTHER, OWNER)).toBe(false);
    expect(isCommunityOwner(null, OWNER)).toBe(false);
  });

  it("persists dismissal per community and wallet", () => {
    dismissOwnerOnboarding(COMMUNITY_A, OWNER);

    expect(readOwnerOnboardingState(COMMUNITY_A, OWNER).dismissed).toBe(true);
    expect(readOwnerOnboardingState(COMMUNITY_A, OTHER).dismissed).toBe(false);
    expect(readOwnerOnboardingState(COMMUNITY_B, OWNER).dismissed).toBe(false);
    expect(localStorage.getItem(ownerOnboardingStorageKey(COMMUNITY_A, OWNER))).toContain(
      '"dismissed":true',
    );
  });

  it("restores a dismissed checklist without dropping share completion", () => {
    markOwnerOnboardingShareCompleted(COMMUNITY_A, OWNER);
    dismissOwnerOnboarding(COMMUNITY_A, OWNER);

    expect(restoreOwnerOnboarding(COMMUNITY_A, OWNER)).toMatchObject({
      dismissed: false,
      shareCompleted: true,
    });
  });

  it("clears the local record so a later visit is a first run", () => {
    dismissOwnerOnboarding(COMMUNITY_A, OWNER);
    clearOwnerOnboardingState(COMMUNITY_A, OWNER);
    expect(readOwnerOnboardingState(COMMUNITY_A, OWNER)).toEqual({
      version: 1,
      dismissed: false,
      shareCompleted: false,
    });
  });

  it("ignores corrupt stored payloads", () => {
    localStorage.setItem(ownerOnboardingStorageKey(COMMUNITY_A, OWNER), "{not json");
    expect(readOwnerOnboardingState(COMMUNITY_A, OWNER).dismissed).toBe(false);
  });
});

describe("owner onboarding steps and progress", () => {
  it("deep-links mint, share, propose, and delegation actions", () => {
    const steps = buildOwnerOnboardingSteps(COMMUNITY_A);
    expect(steps.map((step) => step.id)).toEqual([
      "mintMembers",
      "shareLink",
      "firstProposal",
      "verifyDelegation",
    ]);
    expect(steps[0]?.href).toBe(`/community?community=${COMMUNITY_A}#mint-members`);
    expect(steps[1]?.href).toBe("#share-invite-link");
    expect(steps[2]?.href).toBe(`/communities/${COMMUNITY_A}/proposals#create-proposal`);
    expect(steps[3]?.href).toBe(`/community?community=${COMMUNITY_A}#verify-delegation`);
  });

  it("auto-checks detectable completed steps", () => {
    expect(
      deriveOwnerOnboardingProgress({
        totalSupply: 2,
        shareCompleted: true,
        storedProposalCount: 1,
        ownerDelegate: OWNER,
        ownerVotes: 2,
      }),
    ).toEqual({
      mintMembers: true,
      shareLink: true,
      firstProposal: true,
      verifyDelegation: true,
    });
  });
});
