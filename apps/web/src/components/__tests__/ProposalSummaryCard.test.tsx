import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ProposalSummaryCard } from "@/components/ProposalSummaryCard";
import type { ProposalSummary } from "@/lib/proposal-events";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";
import {
  VERSIONED_PROPOSAL_DESCRIPTION,
  VERSIONED_PROPOSAL_DRAFT,
} from "@/lib/proposal-metadata/fixtures";

const FULL_ID = "ab".repeat(32);

function baseSummary(
  overrides: Partial<Omit<ProposalSummary, "voteEnd" | "voteSnapshot" | "description">> & {
    voteEnd?: number | null;
    voteSnapshot?: number | null;
    description?: string | null;
  } = {},
): Pick<ProposalSummary, "proposalId"> & {
    proposer?: string | null;
    voteSnapshot?: number | null;
    voteEnd?: number | null;
    description?: string | null;
  } {
  return {
    proposalId: FULL_ID,
    ...overrides,
  };
}

describe("ProposalSummaryCard", () => {
  it("shows an exact deadline and approximate time at the last known ledger", () => {
    render(
      <ProposalSummaryCard
        summary={baseSummary({ voteSnapshot: 10_000, voteEnd: 20_000 })}
        currentLedger={19_280}
        stateStatus="ready"
        stateLabel="Active"
      />,
    );

    expect(screen.getByText("Voting end ledger:").parentElement).toHaveTextContent(
      "Voting end ledger: 20000 (Approx. ~1h remaining at last scan; assumes ~5s/ledger)",
    );
    expect(screen.getByText(/Approx\. ~1h remaining/)).toHaveAttribute(
      "title",
      expect.stringMatching(/~5s per ledger/),
    );
  });

  it("shows a window estimate without a head ledger and none without a deadline", () => {
    const { rerender } = render(
      <ProposalSummaryCard
        summary={baseSummary({ voteSnapshot: 19_280, voteEnd: 20_000 })}
        stateStatus="ready"
      />,
    );
    expect(screen.getByText(/Approx\. voting window: ~1h/)).toBeInTheDocument();

    rerender(
      <ProposalSummaryCard
        summary={baseSummary({ voteSnapshot: 19_280, voteEnd: null })}
        stateStatus="ready"
      />,
    );
    expect(screen.getByText("Voting end ledger:").parentElement).toHaveTextContent(
      "Voting end ledger: Unavailable",
    );
    expect(screen.queryByText(/Approx\./)).not.toBeInTheDocument();
  });

  it("renders a complete summary with accessible detail link", () => {
    render(
      <ProposalSummaryCard
        summary={baseSummary({
          description: "Fund community grants",
          proposer: "GABCDEFGHIJKLMNOPQRSTUVWXYZ",
        })}
        showDescription
        stateStatus="ready"
        stateLabel="Active"
      />,
    );

    const link = screen.getByRole("link", {
      name: new RegExp(`View proposal ${FULL_ID}, state Active`),
    });
    expect(link).toHaveAttribute("href", `/proposals/${FULL_ID}`);
    expect(screen.getByText("Fund community grants")).toBeInTheDocument();
    expect(screen.getByText("GABCDEFGHIJKLMNOPQRSTUVWXYZ")).toBeInTheDocument();
  });

  it("clamps long descriptions without nested interactive controls", () => {
    const longDescription = "A".repeat(280);
    const { container } = render(
      <ProposalSummaryCard
        summary={baseSummary({ description: longDescription })}
        showDescription
        stateStatus="ready"
        stateLabel="Active"
      />,
    );

    const description = screen.getByText(longDescription);
    expect(description.tagName).toBe("P");
    expect(description.className).toContain("line-clamp-2");
    expect(description).toHaveAttribute("title", longDescription);
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(description.closest("a")).toBeTruthy();
    expect(description.querySelector("button,a")).toBeNull();
  });

  it("shows an explicit fallback for empty and unavailable descriptions", () => {
    const { rerender } = render(
      <ProposalSummaryCard
        summary={baseSummary({ description: "" })}
        showDescription
        stateStatus="ready"
        stateLabel="Pending"
      />,
    );
    expect(screen.getByText("Description unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No description provided")).not.toBeInTheDocument();

    rerender(
      <ProposalSummaryCard
        summary={baseSummary({ description: null })}
        showDescription
        stateStatus="ready"
        stateLabel="Pending"
      />,
    );
    expect(screen.getByText("Description unavailable")).toBeInTheDocument();
  });

  it("shows placeholders for partial optional metadata", () => {
    render(
      <ProposalSummaryCard
        summary={baseSummary({
          proposer: null,
        })}
        stateStatus="ready"
        stateLabel="Pending"
      />,
    );

    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });

  it("supports loading and failed state presentation", () => {
    const { rerender } = render(
      <ProposalSummaryCard
        summary={baseSummary()}
        stateStatus="loading"
      />,
    );
    expect(screen.getByText("…")).toBeInTheDocument();

    const onRetryState = vi.fn();
    rerender(
      <ProposalSummaryCard
        summary={baseSummary()}
        stateStatus="unavailable"
        onRetryState={onRetryState}
      />,
    );
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: `Retry loading state for proposal ${FULL_ID}`,
      }),
    );
    expect(onRetryState).toHaveBeenCalledTimes(1);
  });

  it("copies the proposal id via the shared identifier control", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    render(
      <ProposalSummaryCard
        summary={baseSummary()}
        stateStatus="ready"
        stateLabel="Active"
        onCopyId={() => void navigator.clipboard.writeText(FULL_ID)}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: `Copy proposal ID ${FULL_ID}` }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(FULL_ID);
  });

  it("keeps long proposal IDs from breaking the layout", () => {
    const { container } = render(
      <ProposalSummaryCard
        summary={baseSummary({ proposalId: "ff".repeat(32) })}
        stateStatus="ready"
        stateLabel="Queued"
      />,
    );

    const mono = container.querySelector(".truncate.font-mono");
    expect(mono).toBeTruthy();
    expect(mono).toHaveAttribute("title", "ff".repeat(32));
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      `/proposals/${"ff".repeat(32)}`,
    );
  });
  it("marks a proposal another one has replaced", () => {
    const replacement = "cd".repeat(32);
    render(
      <ProposalSummaryCard
        summary={baseSummary()}
        stateStatus="ready"
        stateLabel="Defeated"
        supersededBy={replacement}
      />,
    );

    // A replaced proposal listed as plainly as the current one is how a voter
    // ends up reading the wrong text.
    expect(screen.getByTestId("superseded-chip")).toHaveAttribute(
      "title",
      `Replaced by proposal ${replacement}`,
    );
    expect(screen.getByRole("link").getAttribute("aria-label")).toContain("superseded");
  });

  it("says nothing about superseding when nothing replaced it", () => {
    render(
      <ProposalSummaryCard summary={baseSummary()} stateStatus="ready" stateLabel="Active" />,
    );

    expect(screen.queryByTestId("superseded-chip")).toBeNull();
    expect(screen.getByRole("link").getAttribute("aria-label")).not.toContain("superseded");
  });

  it("renders Join discussion outside the detail link when a URL is present", () => {
    render(
      <ProposalSummaryCard
        summary={baseSummary({ description: VERSIONED_PROPOSAL_DESCRIPTION })}
        showDescription
        stateStatus="ready"
        stateLabel="Active"
      />,
    );

    const detail = screen.getByRole("link", {
      name: new RegExp(`View proposal ${FULL_ID}, state Active`),
    });
    const join = screen.getByRole("link", { name: /Join discussion/ });
    expect(join).toHaveAttribute("href", VERSIONED_PROPOSAL_DRAFT.discussionUrl);
    expect(join).toHaveAttribute("rel", "noopener noreferrer");
    expect(join).toHaveAttribute("target", "_blank");
    expect(detail.contains(join)).toBe(false);
    expect(screen.getByText(VERSIONED_PROPOSAL_DRAFT.title)).toBeInTheDocument();
  });

  it("still renders versioned proposals that omit a discussion URL", () => {
    const description = serializeProposalMetadata({
      ...VERSIONED_PROPOSAL_DRAFT,
      discussionUrl: null,
    });
    render(
      <ProposalSummaryCard
        summary={baseSummary({ description })}
        showDescription
        stateStatus="ready"
        stateLabel="Active"
      />,
    );

    expect(screen.getByText(VERSIONED_PROPOSAL_DRAFT.title)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join discussion/ })).toBeNull();
    expect(
      screen.getByRole("link", {
        name: new RegExp(`View proposal ${FULL_ID}, state Active`),
      }),
    ).toBeInTheDocument();
  });
});
