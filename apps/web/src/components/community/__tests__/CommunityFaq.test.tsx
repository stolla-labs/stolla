import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CommunityFaqAccordion } from "../CommunityFaqAccordion";
import { CommunityFaqSettings } from "../CommunityFaqSettings";
import { addCommunityFaqItem } from "@/lib/community/faq";

describe("Community FAQ UI (#526)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("hides the FAQ section completely when empty", () => {
    const { container } = render(<CommunityFaqAccordion communityId="empty-comm" />);
    expect(container.firstChild).toBeNull();
  });

  it("renders accessible guest-readable accordion and strips unsafe HTML", () => {
    addCommunityFaqItem(
      "comm-guest",
      "How do proposals pass?",
      '<script>alert("xss")</script>Proposals require **quorum** and For > Against. Read [Docs](https://docs.stolla.xyz).',
    );

    render(<CommunityFaqAccordion communityId="comm-guest" />);
    const trigger = screen.getByRole("button", { name: /How do proposals pass\?/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const region = screen.getByRole("region", { name: /How do proposals pass/ });
    expect(region).toHaveTextContent(/Proposals require quorum and For > Against/i);
    expect(region.innerHTML).not.toContain("<script>");

    const docsLink = screen.getByRole("link", { name: "Docs" });
    expect(docsLink).toHaveAttribute("href", "https://docs.stolla.xyz");
    expect(docsLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("lets owners add, edit, and delete FAQ items while hiding editor for non-owners", () => {
    const { rerender } = render(
      <CommunityFaqSettings communityId="comm-owner" allowed={false} />,
    );
    expect(screen.queryByRole("heading", { name: /Community FAQ/i })).toBeNull();

    rerender(<CommunityFaqSettings communityId="comm-owner" allowed />);
    fireEvent.change(screen.getByLabelText("Question"), {
      target: { value: "When does voting end?" },
    });
    fireEvent.change(screen.getByLabelText("Answer"), {
      target: { value: "After the voting period closes." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add FAQ item" }));
    expect(screen.getByText("FAQ item added.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Edit FAQ When does voting end\?/ }));
    fireEvent.change(screen.getByLabelText("Answer"), {
      target: { value: "After `votingPeriod` ledgers elapse." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update FAQ item" }));
    expect(screen.getByText("FAQ item updated.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Delete FAQ When does voting end\?/ }));
    expect(screen.getByText("FAQ item removed.")).toBeVisible();
  });
});
