import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createReadOnlyNftClient: vi.fn(),
  getStoredProposalIdsFor: vi.fn(),
}));

vi.mock("@/lib/contracts", () => ({
  createReadOnlyNftClient: mocks.createReadOnlyNftClient,
  getStoredProposalIdsFor: mocks.getStoredProposalIdsFor,
}));

import { detectOwnerOnboardingProgress } from "./ownerOnboardingDetect";
import { markOwnerOnboardingShareCompleted } from "./ownerOnboarding";

const COMMUNITY_ID = "ab".repeat(32);
const OWNER = "GOWNER";
const GOVERNOR = "CB".padEnd(56, "B");
const NFT = "CA".padEnd(56, "A");

describe("detectOwnerOnboardingProgress", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.getStoredProposalIdsFor.mockReturnValue([]);
    mocks.createReadOnlyNftClient.mockReturnValue({
      get_total_supply: vi.fn().mockResolvedValue({ result: 3n }),
      get_delegate: vi.fn().mockResolvedValue({ result: OWNER }),
      get_votes: vi.fn().mockResolvedValue({ result: 3n }),
    });
  });

  it("marks mint, proposal, and delegation complete from detectable reads", async () => {
    mocks.getStoredProposalIdsFor.mockReturnValue(["abc"]);
    markOwnerOnboardingShareCompleted(COMMUNITY_ID, OWNER);

    await expect(
      detectOwnerOnboardingProgress({
        communityId: COMMUNITY_ID,
        walletAddress: OWNER,
        nftContract: NFT,
        governorContract: GOVERNOR,
      }),
    ).resolves.toEqual({
      mintMembers: true,
      shareLink: true,
      firstProposal: true,
      verifyDelegation: true,
    });
  });

  it("leaves steps unchecked when contract reads fail", async () => {
    mocks.createReadOnlyNftClient.mockReturnValue({
      get_total_supply: vi.fn().mockRejectedValue(new Error("rpc")),
      get_delegate: vi.fn().mockRejectedValue(new Error("rpc")),
      get_votes: vi.fn().mockRejectedValue(new Error("rpc")),
    });

    await expect(
      detectOwnerOnboardingProgress({
        communityId: COMMUNITY_ID,
        walletAddress: OWNER,
        nftContract: NFT,
        governorContract: GOVERNOR,
      }),
    ).resolves.toEqual({
      mintMembers: false,
      shareLink: false,
      firstProposal: false,
      verifyDelegation: false,
    });
  });
});
