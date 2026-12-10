import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  VERIFIED_BADGE_DISCLAIMER,
  VERIFIED_CRITERIA_PATH,
  getVerifiedCommunityIds,
  isVerifiedCommunity,
  parseVerifiedAllowlist,
} from "./verified";
import { VerifiedCommunityBadge } from "@/components/community/VerifiedCommunityBadge";

describe("verified community allowlist and badge", () => {
  it("parses comma-separated allowlists case-insensitively", () => {
    expect(parseVerifiedAllowlist(" AA11 , bb22 ,, ")).toEqual(["aa11", "bb22"]);
    const set = getVerifiedCommunityIds("CC33,dd44");
    expect(set.has("cc33")).toBe(true);
    expect(set.has("dd44")).toBe(true);
  });

  it("returns true only for communities in the allowlist", () => {
    const allowlist = ["comm-verified-1"];
    expect(isVerifiedCommunity("COMM-VERIFIED-1", allowlist)).toBe(true);
    expect(isVerifiedCommunity("comm-unverified", allowlist)).toBe(false);
    expect(isVerifiedCommunity("", allowlist)).toBe(false);
  });

  it("renders nothing for unverified communities and links to criteria for verified ones", () => {
    const { container, rerender } = render(
      <VerifiedCommunityBadge
        communityId="comm-unverified"
        allowlist={["comm-verified-1"]}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <VerifiedCommunityBadge
        communityId="comm-verified-1"
        allowlist={["comm-verified-1"]}
      />,
    );
    const badge = screen.getByTestId("verified-community-badge");
    expect(badge.textContent).toContain("Verified");
    expect(badge.getAttribute("href")).toBe(VERIFIED_CRITERIA_PATH);
    expect(badge.getAttribute("title")).toBe(VERIFIED_BADGE_DISCLAIMER);
    expect(VERIFIED_BADGE_DISCLAIMER.toLowerCase()).toContain("not an endorsement or investment advice");
  });
});
