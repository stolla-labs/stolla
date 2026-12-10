import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { VoteAlignment } from "./VoteAlignment";

const makeTotals = (forVotes: bigint, againstVotes: bigint, abstainVotes = BigInt(0)) => ({
  for: forVotes,
  against: againstVotes,
  abstain: abstainVotes,
  total: forVotes + againstVotes + abstainVotes,
});

describe("VoteAlignment", () => {
  it("renders nothing until totals and voter ballot both exist", () => {
    const { container, rerender } = render(
      <VoteAlignment totals={null} userVote={1} />,
    );
    expect(container.firstChild).toBeNull();

    rerender(<VoteAlignment totals={makeTotals(BigInt(0), BigInt(0))} userVote={1} />);
    expect(container.firstChild).toBeNull();

    rerender(<VoteAlignment totals={makeTotals(BigInt(5), BigInt(2))} userVote={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders text alignment status when aligned with majority", () => {
    render(<VoteAlignment totals={makeTotals(BigInt(8), BigInt(3))} userVote={1} />);
    expect(screen.getByText("With current majority")).toBeInTheDocument();
    expect(screen.getByText(/aligned with the current For majority/i)).toBeInTheDocument();
  });

  it("renders neutral accessible explanation for ties and minority views", () => {
    const { rerender } = render(
      <VoteAlignment totals={makeTotals(BigInt(4), BigInt(4))} userVote={0} />,
    );
    expect(screen.getByText("For and Against are tied")).toBeInTheDocument();

    rerender(<VoteAlignment totals={makeTotals(BigInt(12), BigInt(4))} userVote={0} />);
    expect(screen.getByText("Different from current majority")).toBeInTheDocument();
    expect(screen.getByText(/differs from the current For majority/i)).toBeInTheDocument();
  });
});
