import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CommunityTreasuryPanel } from "../CommunityTreasuryPanel";

describe("CommunityTreasuryPanel (#504)", () => {
  it("shows a guest-safe setup CTA without crashing when treasury is not configured", () => {
    render(
      <CommunityTreasuryPanel
        communityId="comm-1"
        governorContractId="CGOV1"
        treasuryContractId={null}
      />,
    );
    expect(
      screen.getByText(/No Treasury contract is configured for this community yet/i),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Configure treasury" })).toHaveAttribute(
      "href",
      "/communities/comm-1/settings",
    );
  });

  it("renders formatted USDC/XLM balances and executed spends with proposal links", async () => {
    render(
      <CommunityTreasuryPanel
        communityId="comm-1"
        governorContractId="CGOV1"
        treasuryContractId="CTREASURY1234567890"
        assets={[
          { symbol: "USDC", contractId: "CUSDC", decimals: 7 },
          { symbol: "XLM", contractId: "CXLM", decimals: 7 },
        ]}
        readBalance={async (assetId) =>
          assetId === "CUSDC" ? BigInt(250_0000000) : BigInt(1000_0000000)
        }
        spends={[
          {
            proposalId: "aa".repeat(32),
            proposalHref: `/communities/comm-1/proposals/${"aa".repeat(32)}`,
            assetContract: "CUSDC",
            assetSymbol: "USDC",
            recipient: "GRECIPIENT12345678",
            rawAmount: BigInt(50_0000000),
            formattedAmount: "500 USDC",
            reference: null,
            executedAt: "2026-06-05T12:00:00Z",
          },
        ]}
      />,
    );

    await waitFor(() => expect(screen.getByText("250 USDC")).toBeVisible());
    expect(screen.getByText("1,000 XLM")).toBeVisible();
    expect(screen.getByText("500 USDC")).toBeVisible();
    expect(screen.getByRole("link", { name: "View proposal" })).toHaveAttribute(
      "href",
      `/communities/comm-1/proposals/${"aa".repeat(32)}`,
    );
  });
});
