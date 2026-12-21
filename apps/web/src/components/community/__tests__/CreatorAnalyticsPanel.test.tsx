import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProposalState } from "@/lib/proposalState";
import type { CreatorAnalyticsInput } from "@/lib/community/creator-analytics";
import * as proposalExport from "@/lib/proposal-export";

vi.mock("@/context/WalletProvider", () => ({
  useOptionalWallet: () => ({ address: null }),
}));

import { CreatorAnalyticsPanel } from "../CreatorAnalyticsPanel";

const OWNER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const COMMUNITY_ID = "ab".repeat(32);

const filled: CreatorAnalyticsInput = {
  latestLedger: 2_000_000,
  rosterAddresses: [
    "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4",
    "GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3",
  ],
  rosterHasMore: false,
  totalSupply: 2,
  membershipEvents: [
    {
      ledger: 1_990_000,
      tokenId: 0,
      from: null,
      to: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4",
    },
    {
      ledger: 1_991_000,
      tokenId: 1,
      from: null,
      to: "GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3",
    },
  ],
  votes: [
    {
      proposalId: "aa",
      voter: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4",
      ledger: 1_992_020,
    },
  ],
  proposals: [
    {
      id: "aa",
      createdLedger: 1_992_000,
      voteSnapshot: 1_992_010,
      voteEnd: 1_993_000,
      state: ProposalState.Succeeded,
    },
  ],
  historyPartial: false,
  computedAt: "2026-12-21T00:00:00.000Z",
};

const empty: CreatorAnalyticsInput = {
  latestLedger: 2_000_000,
  rosterAddresses: [],
  rosterHasMore: false,
  totalSupply: 0,
  membershipEvents: [],
  votes: [],
  proposals: [],
  historyPartial: false,
  computedAt: "2026-12-21T00:00:00.000Z",
};

describe("CreatorAnalyticsPanel", () => {
  beforeEach(() => {
    vi.spyOn(proposalExport, "downloadFile").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hides the panel from non-owners", () => {
    const { container } = render(
      <CreatorAnalyticsPanel
        communityId={COMMUNITY_ID}
        owner={OWNER}
        nftContractId="CNFT"
        governorContractId="CGOV"
        createdAtLedger={100}
        viewerAddress={OTHER}
        loadInput={async () => filled}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("creator-analytics-panel")).not.toBeInTheDocument();
  });

  it("shows turnout for the owner and labels freshness", async () => {
    render(
      <CreatorAnalyticsPanel
        communityId={COMMUNITY_ID}
        owner={OWNER}
        nftContractId="CNFT"
        governorContractId="CGOV"
        createdAtLedger={100}
        viewerAddress={OWNER}
        loadInput={async () => filled}
      />,
    );

    expect(await screen.findByTestId("analytics-turnout")).toHaveTextContent(
      "1 / 2 (50%)",
    );
    expect(screen.getByTestId("creator-analytics-freshness")).toHaveTextContent(
      "ledger 2000000",
    );
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(proposalExport.downloadFile).toHaveBeenCalled();
  });

  it("shows zeros and invite/claim CTAs for an empty community", async () => {
    render(
      <CreatorAnalyticsPanel
        communityId={COMMUNITY_ID}
        owner={OWNER}
        nftContractId="CNFT"
        governorContractId="CGOV"
        createdAtLedger={100}
        viewerAddress={OWNER}
        loadInput={async () => empty}
      />,
    );

    expect(await screen.findByTestId("creator-analytics-empty")).toBeInTheDocument();
    expect(screen.getByTestId("analytics-members")).toHaveTextContent("0");
    expect(screen.getByTestId("analytics-turnout")).toHaveTextContent("0 / 0 (0%)");
    expect(screen.getByRole("link", { name: "Invite members" })).toHaveAttribute(
      "href",
      `/communities/${COMMUNITY_ID}?invite=1`,
    );
    expect(
      screen.getByRole("link", { name: "Claim or mint membership" }),
    ).toHaveAttribute("href", `/community?community=${COMMUNITY_ID}`);
  });
});
