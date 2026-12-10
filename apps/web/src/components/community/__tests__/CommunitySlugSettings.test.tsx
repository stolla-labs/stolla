import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CommunitySlugSettings } from "../CommunitySlugSettings";
import { getCommunitySlug, setCommunitySlug } from "@/lib/community/slugs";

describe("CommunitySlugSettings (#478)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders only for owners and shows validation / collision / save feedback", () => {
    const { rerender } = render(
      <CommunitySlugSettings communityId="c1" allowed={false} />,
    );
    expect(screen.queryByRole("heading", { name: /Canonical community slug/i })).toBeNull();

    setCommunitySlug("c2", "taken-slug");

    rerender(<CommunitySlugSettings communityId="c1" allowed />);
    const input = screen.getByLabelText("Slug");
    fireEvent.change(input, { target: { value: "admin" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/reserved/i);

    fireEvent.change(input, { target: { value: "taken-slug" } });
    fireEvent.click(screen.getByRole("button", { name: "Save slug" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/already assigned/i);

    fireEvent.change(input, { target: { value: "open-builders" } });
    fireEvent.click(screen.getByRole("button", { name: "Save slug" }));
    expect(screen.getByRole("status")).toHaveTextContent("/c/open-builders");
    expect(getCommunitySlug("c1")).toBe("open-builders");
  });
});
