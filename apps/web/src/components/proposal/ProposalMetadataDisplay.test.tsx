import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProposalMetadataDisplay } from "./ProposalMetadataDisplay";
import {
  LEGACY_PROPOSAL_DESCRIPTION,
  VERSIONED_PROPOSAL_DESCRIPTION,
  VERSIONED_PROPOSAL_DRAFT,
} from "@/lib/proposal-metadata/fixtures";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";

describe("ProposalMetadataDisplay", () => {
  it("renders versioned fields and a hardened Join discussion link", () => {
    render(<ProposalMetadataDisplay description={VERSIONED_PROPOSAL_DESCRIPTION} />);
    expect(screen.getByRole("heading", { name: /Fund Unicode/ })).toBeVisible();
    expect(screen.getByText(/deterministic proposal metadata/)).toBeVisible();
    const link = screen.getByRole("link", { name: /Join discussion/ });
    expect(link).toHaveAttribute("href", VERSIONED_PROPOSAL_DRAFT.discussionUrl);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByTestId("discussion-empty-state")).toBeNull();
  });

  it("shows empty-state copy when a versioned proposal has no discussion URL", () => {
    const description = serializeProposalMetadata({
      ...VERSIONED_PROPOSAL_DRAFT,
      discussionUrl: null,
    });
    render(<ProposalMetadataDisplay description={description} />);
    expect(screen.getByRole("heading", { name: /Fund Unicode/ })).toBeVisible();
    expect(screen.getByText(/deterministic proposal metadata/)).toBeVisible();
    expect(screen.queryByRole("link", { name: /Join discussion/ })).toBeNull();
    expect(screen.getByTestId("discussion-empty-state")).toHaveTextContent(
      /Creators can attach a public HTTPS discussion/,
    );
  });

  it("renders legacy text without interpreting markup", () => {
    render(<ProposalMetadataDisplay description={LEGACY_PROPOSAL_DESCRIPTION} />);
    expect(screen.getByText(LEGACY_PROPOSAL_DESCRIPTION)).toBeVisible();
    expect(screen.getByText("Legacy proposal format")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Join discussion/ })).toBeNull();
    expect(screen.queryByTestId("discussion-empty-state")).toBeNull();
  });

  it("still renders an older envelope that omitted discussionUrl", () => {
    const raw = `STOLLA_PROPOSAL_METADATA_V1\n${JSON.stringify({
      version: 1,
      title: "Older envelope",
      summary: "Written before discussion URLs existed.",
      body: "Voters can still read this proposal.",
    })}`;
    render(<ProposalMetadataDisplay description={raw} />);
    expect(screen.getByText(/Older envelope/)).toBeVisible();
    expect(screen.getByText("Legacy proposal format")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Join discussion/ })).toBeNull();
  });
});
