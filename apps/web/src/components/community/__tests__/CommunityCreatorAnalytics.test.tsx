import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalState } from "@/lib/proposalState";

const walletMock = vi.hoisted(() => ({
  address: null as string | null,
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({ address: walletMock.address }),
}));

import { CommunityCreatorAnalyticsPanel } from "../CommunityCreatorAnalyticsPanel";

describe("CommunityCreatorAnalyticsPanel (#485)", () => {
  beforeEach(() => {
    walletMock.address = null;
  });

  it("hides analytics completely for guests and non-owners", () => {
    const { rerender, container } = render(
      <CommunityCreatorAnalyticsPanel
        communityId="c1"
        communityOwner="GOWNER"
        nftContractId="CNFT1"
        governorContractId="CGOV1"
        fixtureData={{ memberCount: 0, proposals: [], votes: [] }}
      />,
    );
    expect(container.firstChild).toBeNull();

    walletMock.address = "GMEMBER";
    rerender(
      <CommunityCreatorAnalyticsPanel
        communityId="c1"
        communityOwner="GOWNER"
        nftContractId="CNFT1"
        governorContractId="CGOV1"
        fixtureData={{ memberCount: 0, proposals: [], votes: [] }}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders metrics, partial-history caveat, and zero-state CTAs for owner", () => {
    walletMock.address = "GOWNER";
    const { rerender } = render(
      <CommunityCreatorAnalyticsPanel
        communityId="c1"
        communityOwner="GOWNER"
        nftContractId="CNFT1"
        governorContractId="CGOV1"
        fixtureData={{ memberCount: 0, proposals: [], votes: [] }}
      />,
    );

    expect(screen.getByText(/No member mints or governance proposals recorded yet/i)).toBeVisible();
    expect(screen.getByRole("link", { name: "Mint membership NFT" })).toBeVisible();
    expect(screen.getByText(/Aggregated client-side from NFT member roster/i)).toBeVisible();

    rerender(
      <CommunityCreatorAnalyticsPanel
        communityId="c1"
        communityOwner="GOWNER"
        nftContractId="CNFT1"
        governorContractId="CGOV1"
        fixtureData={{
          memberCount: 2,
          nowMs: Date.parse("2026-06-15T12:00:00.000Z"),
          proposals: [
            {
              proposalId: "p1",
              createdAt: "2026-06-10T10:00:00.000Z",
              state: ProposalState.Executed,
            },
          ],
          votes: [
            { proposalId: "p1", voter: "G1", castAt: "2026-06-10T10:05:00.000Z" },
          ],
        }}
      />,
    );

    expect(screen.getByText(/50%/)).toBeVisible();
    expect(screen.getByText(/100%/)).toBeVisible();
    expect(screen.getByText("5m")).toBeVisible();
  });
});
