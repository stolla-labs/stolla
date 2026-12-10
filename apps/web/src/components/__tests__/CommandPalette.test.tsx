import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import type { Community, CommunityRegistry } from "@/lib/community/types";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  address: null as string | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({ address: mocks.address }),
}));

import { CommandPalette } from "../CommandPalette";

const COMMUNITY_A: Community = {
  record: {
    id: "aa".repeat(32),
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
    name: "Stellar Builders",
    description: "Builder collective",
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
  list: vi.fn().mockResolvedValue({
    communities: [COMMUNITY_A],
    nextCursor: null,
    malformedRecords: 0,
  }),
  get: vi.fn(),
};

describe("CommandPalette (#510)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.address = null;
  });

  it("opens via Cmd/Ctrl+K and button, filters items, and navigates with Enter", async () => {
    render(
      <CommunityRegistryProvider registry={registry}>
        <CommandPalette />
      </CommunityRegistryProvider>,
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeVisible();

    const combobox = screen.getByRole("combobox");
    await screen.findByText("Stellar Builders");

    fireEvent.change(combobox, { target: { value: "Stellar" } });
    expect(screen.getByText("Stellar Builders")).toBeVisible();

    fireEvent.keyDown(combobox, { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith(`/communities/${"aa".repeat(32)}`);
  });

  it("shows empty state cleanly and opens from header button", async () => {
    render(
      <CommunityRegistryProvider registry={registry}>
        <CommandPalette />
      </CommunityRegistryProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Open command palette/i }));
    const combobox = screen.getByRole("combobox");
    await screen.findByText("Stellar Builders");

    fireEvent.change(combobox, { target: { value: "zzzz-no-match" } });
    expect(
      screen.getByText("No matching communities or proposals."),
    ).toBeVisible();
  });
});
