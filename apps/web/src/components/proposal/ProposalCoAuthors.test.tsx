import { Buffer } from "buffer";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import {
  coAuthorsOf,
  EMPTY_PROPOSAL_METADATA_DRAFT,
  PROPOSAL_METADATA_PREFIX,
  PROPOSAL_METADATA_V3_PREFIX,
  parseProposalDescription,
  serializeProposalMetadata,
  validateProposalMetadataDraft,
  type ProposalCoAuthor,
  type ProposalMetadataDraft,
} from "@/lib/proposal-metadata";
import { ProposalMetadataDisplay } from "./ProposalMetadataDisplay";
import { ProposalMetadataFields } from "./ProposalMetadataFields";
import { ProposalSummaryCard } from "@/components/ProposalSummaryCard";

const makeAddress = (seed: number) =>
  StrKey.encodeEd25519PublicKey(Buffer.alloc(32, seed));

const ADDR_A = makeAddress(1);
const ADDR_B = makeAddress(2);

describe("proposal co-authors (#513)", () => {
  it("keeps v1 serialization when coAuthors is empty and writes v3 when present", () => {
    const plain = serializeProposalMetadata({
      title: "Regular proposal",
      summary: "Summary",
      body: "Body copy",
      discussionUrl: null,
      coAuthors: [],
    });
    expect(plain.startsWith(PROPOSAL_METADATA_PREFIX)).toBe(true);

    const withCoAuthors = serializeProposalMetadata({
      title: "Working group proposal",
      summary: "Summary",
      body: "Body copy",
      discussionUrl: null,
      coAuthors: [
        { address: ` ${ADDR_A} `, label: " Research lead " },
        { address: ADDR_B, label: null },
      ],
    });
    expect(withCoAuthors.startsWith(PROPOSAL_METADATA_V3_PREFIX)).toBe(true);

    const parsed = parseProposalDescription(withCoAuthors);
    expect(parsed.kind).toBe("versioned");
    if (parsed.kind !== "versioned") return;
    expect(coAuthorsOf(parsed.metadata)).toEqual([
      { address: ADDR_A, label: "Research lead" },
      { address: ADDR_B, label: null },
    ]);
  });

  it("blocks invalid addresses, duplicate addresses, and exceeding max count pre-submit", () => {
    const base = {
      title: "Proposal",
      summary: "Summary",
      body: "Body",
      discussionUrl: null,
    };

    expect(
      validateProposalMetadataDraft({
        ...base,
        coAuthors: [{ address: "not-a-stellar-key", label: null }],
      }).coAuthors,
    ).toMatch(/Invalid co-author address/i);

    expect(
      validateProposalMetadataDraft({
        ...base,
        coAuthors: [
          { address: ADDR_A, label: "First" },
          { address: ADDR_A, label: "Duplicate" },
        ],
      }).coAuthors,
    ).toMatch(/Duplicate co-author addresses/i);

    const tooMany: ProposalCoAuthor[] = Array.from({ length: 6 }, (_, i) => ({
      address: makeAddress(10 + i),
      label: null,
    }));
    expect(
      validateProposalMetadataDraft({ ...base, coAuthors: tooMany }).coAuthors,
    ).toMatch(/At most 5 co-authors/i);
  });

  it("renders co-authors on detail and card views without implying proposer rights, and omits empty list cleanly", () => {
    const withoutCoAuthors = serializeProposalMetadata({
      title: "Solo proposal",
      summary: "Summary",
      body: "Body",
      discussionUrl: null,
    });
    const { rerender, unmount } = render(
      <ProposalMetadataDisplay description={withoutCoAuthors} />,
    );
    expect(screen.queryByText(/Co-authors/i)).toBeNull();

    const withCoAuthors = serializeProposalMetadata({
      title: "Team proposal",
      summary: "Summary",
      body: "Body",
      discussionUrl: null,
      coAuthors: [{ address: ADDR_A, label: "Treasury WG" }],
    });
    rerender(<ProposalMetadataDisplay description={withCoAuthors} />);
    expect(screen.getByText("Treasury WG")).toBeVisible();
    expect(screen.getByText(/do not hold on-chain proposer rights/i)).toBeVisible();
    unmount();

    render(
      <ProposalSummaryCard
        summary={{ proposalId: "ab".repeat(32), description: withCoAuthors }}
        stateStatus="ready"
        stateLabel="Active"
      />,
    );
    expect(screen.getByText(/Co-authors:/)).toBeVisible();
    expect(screen.getByText(/Treasury WG/)).toBeVisible();
  });

  it("supports adding and removing co-author rows in the create form", () => {
    function Harness() {
      const [draft, setDraft] = useState<ProposalMetadataDraft>({
        ...EMPTY_PROPOSAL_METADATA_DRAFT,
        title: "Working group proposal",
        summary: "Summary copy",
        body: "Body copy",
        coAuthors: [],
      });
      return (
        <ProposalMetadataFields
          value={draft}
          errors={validateProposalMetadataDraft(draft)}
          onChange={(field, val) =>
            setDraft((prev) => ({ ...prev, [field]: val }))
          }
          onCoAuthorsChange={(coAuthors) =>
            setDraft((prev) => ({ ...prev, coAuthors }))
          }
        />
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Add co-author" }));
    const addrInput = screen.getByLabelText("Co-author 1 address");
    fireEvent.change(addrInput, { target: { value: "invalid" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/Invalid co-author address/i);

    fireEvent.click(screen.getByRole("button", { name: "Remove co-author 1" }));
    expect(screen.queryByLabelText("Co-author 1 address")).toBeNull();
  });
});
