import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalHiddenBanner } from "./ProposalHiddenBanner";
import { ProposalSummaryCard } from "@/components/ProposalSummaryCard";
import { hideProposal } from "@/lib/proposals/hidden";

const OWNER = "GOWNER123456";
const GOV = "CGOV123456";
const PID = "ab".repeat(32);

describe("Soft-hide proposal UI (#514)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders direct-URL hidden-by-owner banner with audit info and owner unhide action", () => {
    const map = hideProposal(GOV, {
      proposalId: PID,
      actorAddress: OWNER,
      communityOwner: OWNER,
      reason: "Obsolete duplicate",
      nowIso: "2026-06-05T10:00:00.000Z",
    });
    const onUnhide = vi.fn();

    const { rerender } = render(
      <ProposalHiddenBanner record={map[PID]} canModerate={false} onUnhide={onUnhide} />,
    );
    expect(screen.getByText("Hidden by owner")).toBeVisible();
    expect(screen.getByText(/2026-06-05/)).toBeVisible();
    expect(screen.getByText(/Reason: Obsolete duplicate/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Unhide proposal" })).toBeNull();

    rerender(
      <ProposalHiddenBanner record={map[PID]} canModerate onUnhide={onUnhide} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Unhide proposal" }));
    expect(onUnhide).toHaveBeenCalledTimes(1);
  });

  it("renders a Hidden chip on ProposalSummaryCard when hiddenByOwner is true", () => {
    render(
      <ProposalSummaryCard
        summary={{ proposalId: PID }}
        stateStatus="ready"
        stateLabel="Active"
        hiddenByOwner
      />,
    );
    expect(screen.getByTestId("hidden-proposal-chip")).toHaveTextContent("Hidden");
  });
});
