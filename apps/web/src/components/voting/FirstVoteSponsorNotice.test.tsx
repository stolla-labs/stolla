import { StrKey } from "@stellar/stellar-sdk";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoteActions } from "@/components/VoteActions";

const sponsorAddr = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 31));

describe("VoteActions + FirstVoteSponsorNotice", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders sponsored first-vote copy with once-per-wallet limit when eligible", () => {
    render(
      <VoteActions
        disabled={false}
        pendingVote={null}
        onVote={vi.fn()}
        sponsorEligibility={{
          eligible: true,
          sponsorLabel: "Builders Guild",
          sponsorAddress: sponsorAddr,
          remainingAllowance: 1,
        }}
      />,
    );

    expect(
      screen.getByText(
        "First vote sponsored by Builders Guild (once per wallet per community).",
      ),
    ).toBeInTheDocument();
  });

  it("shows fallback copy after allowance is already spent in that community", () => {
    render(
      <VoteActions
        disabled={false}
        pendingVote={null}
        onVote={vi.fn()}
        sponsorEligibility={{
          eligible: false,
          fallbackToNormalFee: true,
          reason: "already_sponsored",
        }}
      />,
    );

    expect(
      screen.getByText(
        "First-vote sponsorship already used in this community. Standard network fee applies.",
      ),
    ).toBeInTheDocument();
  });
});
