import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_PROPOSAL_METADATA_DRAFT,
  type ProposalMetadataDraft,
} from "@/lib/proposal-metadata";
import { CommunityProposalTemplatesSettings } from "@/components/community/CommunityProposalTemplatesSettings";
import { ProposalTemplatePicker } from "./ProposalTemplatePicker";
import { ProposalMetadataFields } from "./ProposalMetadataFields";

describe("Proposal templates UI (#505)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("allows community owners to save and delete templates and hides controls for non-owners", () => {
    const { rerender } = render(
      <CommunityProposalTemplatesSettings communityId="c1" allowed={false} />,
    );
    expect(screen.queryByRole("heading", { name: /Recurring proposal templates/i })).toBeNull();

    rerender(<CommunityProposalTemplatesSettings communityId="c1" allowed />);
    fireEvent.change(screen.getByLabelText("Template name"), {
      target: { value: "Treasury Cycle" },
    });
    fireEvent.change(screen.getByLabelText("Title template"), {
      target: { value: "Treasury Ops {{month}}" },
    });
    fireEvent.change(screen.getByLabelText("Summary template"), {
      target: { value: "Ops budget for {{month}}" },
    });
    fireEvent.change(screen.getByLabelText("Body template"), {
      target: { value: "Scope for {{month}} operations." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));

    expect(screen.getByText(/Saved template "Treasury Cycle"/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Delete template Treasury Cycle" }));
    expect(screen.getByText("Template removed.")).toBeVisible();
  });

  it("instantiates an editable draft with period values without submitting on-chain", () => {
    const onSubmitTx = vi.fn();

    function CreateFormHarness() {
      const [draft, setDraft] = useState<ProposalMetadataDraft>({
        ...EMPTY_PROPOSAL_METADATA_DRAFT,
      });
      return (
        <div>
          <ProposalTemplatePicker
            scopeId="c1"
            currentDraft={draft}
            onApplyTemplate={setDraft}
          />
          <ProposalMetadataFields
            value={draft}
            errors={{}}
            onChange={(field, val) => setDraft((prev) => ({ ...prev, [field]: val }))}
          />
          <button type="button" onClick={onSubmitTx}>
            Submit proposal
          </button>
        </div>
      );
    }

    render(<CreateFormHarness />);
    fireEvent.change(screen.getByLabelText("month"), {
      target: { value: "March 2027" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use template" }));

    expect(screen.getByRole("textbox", { name: /^Title/ })).toHaveValue(
      "Ops & Contributor Stipends - March 2027",
    );
    expect(screen.getByRole("status")).toHaveTextContent("{{amount}}");
    expect(onSubmitTx).not.toHaveBeenCalled();
  });
});
