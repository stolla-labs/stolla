import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  ProposalOutcomeSummary,
  proposalCanonicalPath,
} from "./ProposalOutcomeSummary";

const id = "ab".repeat(32);
const totals = {
  for: BigInt(600),
  against: BigInt(300),
  abstain: BigInt(100),
  total: BigInt(1000),
};

afterEach(() => vi.unstubAllGlobals());

function renderOutcome(state: string, extra = {}) {
  return render(
    <ProposalOutcomeSummary
      state={state}
      totals={totals}
      quorum={BigInt(500)}
      canonicalPath={proposalCanonicalPath(id, "C123")}
      {...extra}
    />,
  );
}

describe("ProposalOutcomeSummary", () => {
  it.each([
    ["Succeeded", "passed"],
    ["Defeated", "did not pass"],
    ["Executed", "executed"],
    ["Canceled", "canceled"],
  ])("shows the outcome, totals and quorum for %s", (state, text) => {
    renderOutcome(state);
    const region = screen.getByRole("region", { name: `Outcome: ${state}` });
    expect(region).toHaveTextContent(text);
    expect(region).toHaveTextContent("600");
    expect(region).toHaveTextContent("300");
    expect(region).toHaveTextContent("100");
    expect(region).toHaveTextContent("1,000");
    expect(region).toHaveTextContent("Quorum reached: 700 of 500 votes.");
  });

  it("reports quorum not reached for a defeated proposal", () => {
    renderOutcome("Defeated", { quorum: BigInt(900) });
    expect(screen.getByText("Quorum not reached: 700 of 900 votes.")).toBeInTheDocument();
  });

  it("does not claim a quorum result from incomplete history", () => {
    renderOutcome("Defeated", { quorum: BigInt(900), incomplete: true });
    expect(screen.getByText(/Quorum not verified/)).toBeInTheDocument();
    expect(screen.getByText(/lower bound/)).toBeInTheDocument();
  });

  it("handles unavailable totals and quorum", () => {
    renderOutcome("Succeeded", { totals: null, quorum: null });
    expect(screen.getByText("Vote totals unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Quorum result unavailable.")).toBeInTheDocument();
  });

  it.each(["Pending", "Active", "Queued", "Expired"])(
    "renders nothing while %s",
    (state) => {
      const { container } = renderOutcome(state);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it("copies the canonical community proposal URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderOutcome("Succeeded");
    fireEvent.click(screen.getByRole("button", { name: "Copy proposal outcome link" }));
    expect(await screen.findByText("Proposal link copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/communities/C123/proposals/${id}`,
    );
  });

  it("reports a copy failure", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    renderOutcome("Executed");
    fireEvent.click(screen.getByRole("button", { name: "Copy proposal outcome link" }));
    expect(await screen.findByText("Could not copy proposal link.")).toBeInTheDocument();
  });

  it("falls back to the global proposal path without a community", () => {
    expect(proposalCanonicalPath(id)).toBe(`/proposals/${id}`);
  });
});
