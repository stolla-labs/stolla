import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import { saveDelegateStatement } from "@/lib/community/delegates";
import type { Community, CommunityRegistry } from "@/lib/community/types";

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({ address: null }),
}));

import { CommunityDelegatesContent } from "@/components/community/CommunityDelegatesContent";

const CID = "aa".repeat(32);

const COMMUNITY: Community = {
  record: {
    id: CID,
    nftContract: "CNFT1",
    governorContract: "CGOV1",
    creator: "GCREATOR",
    communityOwner: "GOWNER",
    createdAtLedger: 100,
    creationIndex: 1,
    metadataUri: "ipfs://cid",
    metadataHash: "bb".repeat(32),
    metadataSchemaVersion: 1,
  },
  metadata: {
    schemaVersion: 1,
    name: "Alpha Guild",
    description: "Guild description",
    externalLinks: [],
  },
  metadataError: null,
  governance: {
    votingDelay: 1,
    votingPeriod: 100,
    proposalThreshold: "1",
    quorum: "1",
    unavailableFields: [],
  },
};

const registry: CommunityRegistry = {
  list: vi.fn(),
  get: vi.fn().mockResolvedValue({ status: "found", community: COMMUNITY }),
};

describe("CommunityDelegatesContent (#489)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders ranked delegates with truncated address, power, and expandable statement", async () => {
    const delegateAddress = "GDELEGATE_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890ABCDEFGH";
    saveDelegateStatement(CID, delegateAddress, "Transparent quarterly budget reviews.");

    render(
      <CommunityRegistryProvider registry={registry}>
        <CommunityDelegatesContent
          communityId={CID}
          client={{
            get_total_supply: async () => ({ result: 1 }),
            owner_of: async () => ({ result: "GMEMBER1" }),
            get_delegate: async () => ({ result: delegateAddress }),
            get_votes: async () => ({ result: BigInt(12) }),
          }}
        />
      </CommunityRegistryProvider>,
    );

    await waitFor(() => expect(screen.getByText(/Voting power:/)).toBeVisible());
    expect(screen.getByText("12")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "View statement" }));
    expect(screen.getByText("Transparent quarterly budget reviews.")).toBeVisible();
  });

  it("shows educational empty state when zero delegations exist", async () => {
    render(
      <CommunityRegistryProvider registry={registry}>
        <CommunityDelegatesContent
          communityId={CID}
          client={{
            get_total_supply: async () => ({ result: 1 }),
            owner_of: async () => ({ result: "GMEMBER1" }),
            get_delegate: async () => ({ result: null }),
            get_votes: async () => ({ result: BigInt(0) }),
          }}
        />
      </CommunityRegistryProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText("No active delegates yet")).toBeVisible(),
    );
    expect(
      screen.getByText(/Membership NFTs only gain voting power after the holder delegates/i),
    ).toBeVisible();
  });
});
