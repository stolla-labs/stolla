/** Covers issue #400: the owner checklist on the canonical community detail page. */
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import type { CommunityDetailResult } from "@/lib/community/types";

const mocks = vi.hoisted(() => ({
  useParams: vi.fn(),
  getCommunity: vi.fn(),
  wallet: { address: null as string | null, connect: vi.fn(), isConnecting: false },
}));

vi.mock("next/navigation", () => ({ useParams: mocks.useParams }));
vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => mocks.wallet,
  useOptionalWallet: () => mocks.wallet,
}));
vi.mock("@/components/community/CommunityMemberRoster", () => ({
  CommunityMemberRoster: () => <div data-testid="community-member-roster" />,
}));
vi.mock("@/components/community/GuardianControls", () => ({
  GuardianControls: () => <div data-testid="guardian-controls" />,
}));
vi.mock("@/components/community/CommunityOwnershipSettings", () => ({
  CommunityOwnershipSettings: () => <div data-testid="community-ownership-settings" />,
}));
vi.mock("@/lib/community/ownerOnboardingDetect", () => ({
  detectOwnerOnboardingProgress: vi.fn(async () => ({
    mintMembers: false,
    shareLink: false,
    firstProposal: false,
    verifyDelegation: false,
  })),
}));

import CommunityDetailPage from "@/app/(app)/communities/[id]/page";

const COMMUNITY_ID = "ab".repeat(32);
const OWNER = "GO".padEnd(56, "O");
const MEMBER = "GM".padEnd(56, "M");

const foundResult: CommunityDetailResult = {
  status: "found",
  community: {
    record: {
      id: COMMUNITY_ID,
      nftContract: "CA".padEnd(56, "A"),
      governorContract: "CB".padEnd(56, "B"),
      creator: "GC".padEnd(56, "C"),
      communityOwner: OWNER,
      createdAtLedger: 100,
      creationIndex: 1,
      metadataUri: "https://example.test/community.json",
      metadataHash: "cd".repeat(32),
      metadataSchemaVersion: 1,
    },
    metadata: { schemaVersion: 1, name: "Builders Guild", description: "", externalLinks: [] },
    metadataError: null,
    governance: {
      votingDelay: 10,
      votingPeriod: 100,
      proposalThreshold: "1",
      quorum: "10",
      unavailableFields: [],
    },
  },
};

const registry = { list: vi.fn(), get: vi.fn() };

function renderPage() {
  return render(
    <CommunityRegistryProvider registry={registry}>
      <CommunityDetailPage />
    </CommunityRegistryProvider>,
  );
}

describe("CommunityDetailPage owner onboarding checklist", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.useParams.mockReturnValue({ id: COMMUNITY_ID });
    mocks.wallet.address = null;
    registry.get.mockResolvedValue(foundResult);
    window.history.pushState({}, "", `/communities/${COMMUNITY_ID}`);
  });

  it("hides the owner checklist from a connected non-owner", async () => {
    mocks.wallet.address = MEMBER;
    await act(async () => {
      renderPage();
    });
    await screen.findByText("Builders Guild");
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
  });

  it("shows the owner checklist to the community owner", async () => {
    mocks.wallet.address = OWNER;
    await act(async () => {
      renderPage();
    });
    expect(
      await screen.findByRole("heading", { name: "Owner onboarding checklist" }),
    ).toBeInTheDocument();
    expect(document.getElementById("share-invite-link")).not.toBeNull();
  });
});
