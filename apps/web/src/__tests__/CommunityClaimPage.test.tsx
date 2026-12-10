import { Buffer } from "buffer";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import type { Community, CommunityRegistry } from "@/lib/community/types";
import { saveClaimCampaign } from "@/lib/community/claimCampaign";

const addr = (seed: number) =>
  StrKey.encodeEd25519PublicKey(Buffer.alloc(32, seed));

const OWNER = addr(1);
const ALICE = addr(2);
const STRANGER = addr(3);

const mocks = vi.hoisted(() => ({
  address: null as string | null,
  connect: vi.fn(),
  balance: vi.fn(),
  getVotes: vi.fn(),
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({
    address: mocks.address,
    connect: mocks.connect,
    isConnecting: false,
    signTransaction: vi.fn(),
  }),
}));

vi.mock("@/lib/contracts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/contracts")>()),
  createReadOnlyNftClient: () => ({
    balance: mocks.balance,
    get_votes: mocks.getVotes,
  }),
}));

import { CommunityClaimContent } from "@/components/community/CommunityClaimContent";

const CID = "aa".repeat(32);

const COMMUNITY: Community = {
  record: {
    id: CID,
    nftContract: "CNFT1",
    governorContract: "CGOV1",
    creator: OWNER,
    communityOwner: OWNER,
    createdAtLedger: 10,
    creationIndex: 1,
    metadataUri: "ipfs://cid",
    metadataHash: "bb".repeat(32),
    metadataSchemaVersion: 1,
  },
  metadata: {
    schemaVersion: 1,
    name: "Claim Guild",
    description: "Desc",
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

describe("CommunityClaimContent (#480)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    mocks.balance.mockResolvedValue({ result: 0 });
    mocks.getVotes.mockResolvedValue({ result: BigInt(0) });
  });

  it("explains allowlist denial cleanly for ineligible wallets", async () => {
    saveClaimCampaign(CID, {
      actorAddress: OWNER,
      communityOwner: OWNER,
      mode: "allowlist",
      status: "open",
      supplyCap: 5,
      allowlist: [ALICE],
    });
    mocks.address = STRANGER;

    render(
      <CommunityRegistryProvider registry={registry}>
        <CommunityClaimContent communityId={CID} />
      </CommunityRegistryProvider>,
    );

    await waitFor(() =>
      expect(
        screen.getByText(/not included in the community's published allowlist/i),
      ).toBeVisible(),
    );
    expect(
      screen.queryByRole("button", { name: "Claim membership NFT" }),
    ).toBeNull();
  });

  it("lets eligible wallet claim and surfaces SelfDelegateCallout afterwards", async () => {
    saveClaimCampaign(CID, {
      actorAddress: OWNER,
      communityOwner: OWNER,
      mode: "allowlist",
      status: "open",
      supplyCap: 5,
      allowlist: [ALICE],
    });
    mocks.address = ALICE;
    const executeMint = vi.fn().mockResolvedValue(undefined);

    render(
      <CommunityRegistryProvider registry={registry}>
        <CommunityClaimContent communityId={CID} executeMint={executeMint} />
      </CommunityRegistryProvider>,
    );

    const claimBtn = await screen.findByRole("button", {
      name: "Claim membership NFT",
    });
    fireEvent.click(claimBtn);

    await waitFor(() => expect(executeMint).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText(/Membership NFT claimed successfully/i),
    ).toBeVisible();
    expect(screen.getByText("Activate your voting power")).toBeVisible();
  });
});
