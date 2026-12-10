import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProposalMetadataDisplay } from "./ProposalMetadataDisplay";
import {
  LEGACY_PROPOSAL_DESCRIPTION,
  VERSIONED_PROPOSAL_DESCRIPTION,
} from "@/lib/proposal-metadata/fixtures";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";

describe("ProposalMetadataDisplay", () => {
  it("renders versioned fields and a hardened Join discussion link", () => {
    render(<ProposalMetadataDisplay description={VERSIONED_PROPOSAL_DESCRIPTION} />);
    expect(screen.getByRole("heading", { name: /Fund Unicode/ })).toBeVisible();
    expect(screen.getByText(/deterministic proposal metadata/)).toBeVisible();
    expect(screen.getByRole("link", { name: /Join discussion/ })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
    expect(screen.getByRole("link", { name: /Join discussion/ })).toHaveAttribute(
      "target",
      "_blank",
    );
  });

  it("renders encouraging empty state copy when no discussion link is attached", () => {
    const description = serializeProposalMetadata({
      title: "Treasury update",
      summary: "Keep ops funded.",
      body: "Proposal details without a link.",
      discussionUrl: null,
    });
    render(<ProposalMetadataDisplay description={description} />);
    expect(screen.queryByRole("link", { name: /Join discussion/ })).toBeNull();
    expect(screen.getByText(/No discussion link attached yet/i)).toBeVisible();
  });

  it("renders legacy text without interpreting markup", () => {
    render(<ProposalMetadataDisplay description={LEGACY_PROPOSAL_DESCRIPTION} />);
    expect(screen.getByText(LEGACY_PROPOSAL_DESCRIPTION)).toBeVisible();
    expect(screen.getByText("Legacy proposal format")).toBeVisible();
  });
});
