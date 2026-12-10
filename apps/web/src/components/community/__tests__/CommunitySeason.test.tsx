import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const walletMock = vi.hoisted(() => ({
  address: null as string | null,
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({ address: walletMock.address }),
}));

import { CommunitySeasonBanner } from "../CommunitySeasonBanner";
import { CommunitySeasonSettings } from "../CommunitySeasonSettings";

const SEASON = {
  id: "s-grants",
  name: "Season 3: Ecosystem Grants",
  startDate: "2026-06-01",
  endDate: "2026-06-30",
  tag: "grants",
};

describe("CommunitySeason UI (#515)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    walletMock.address = null;
  });

  it("renders banner for guests inside active window and hides outside window", () => {
    const insideMs = Date.parse("2026-06-15T12:00:00Z");
    const outsideBeforeMs = Date.parse("2026-05-15T12:00:00Z");
    const outsideAfterMs = Date.parse("2026-07-10T12:00:00Z");

    const { rerender, container } = render(
      <CommunitySeasonBanner
        communityId="comm-1"
        communityOwner="GOWNER"
        season={SEASON}
        nowMs={insideMs}
      />,
    );
    expect(screen.getByText("Active season")).toBeVisible();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View "grants" proposals/i })).toHaveAttribute(
      "href",
      "/communities/comm-1/proposals?q=grants",
    );

    rerender(
      <CommunitySeasonBanner
        communityId="comm-1"
        communityOwner="GOWNER"
        season={SEASON}
        nowMs={outsideBeforeMs}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <CommunitySeasonBanner
        communityId="comm-1"
        communityOwner="GOWNER"
        season={SEASON}
        nowMs={outsideAfterMs}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("shows owner preview before start date while hiding from non-owners", () => {
    walletMock.address = "GOWNER";
    const beforeMs = Date.parse("2026-05-25T00:00:00Z");
    render(
      <CommunitySeasonBanner
        communityId="comm-1"
        communityOwner="GOWNER"
        season={SEASON}
        nowMs={beforeMs}
      />,
    );
    expect(screen.getByText("Owner preview (upcoming)")).toBeVisible();
    expect(screen.getByText("Season 3: Ecosystem Grants")).toBeVisible();
  });

  it("allows owners to save and archive seasons in settings", () => {
    render(<CommunitySeasonSettings communityId="comm-1" allowed />);
    fireEvent.change(screen.getByLabelText("Season name"), {
      target: { value: "Q3 Ops" },
    });
    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "2026-07-01" },
    });
    fireEvent.change(screen.getByLabelText("End date"), {
      target: { value: "2026-09-30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save season" }));
    expect(screen.getByText(/Saved governance season "Q3 Ops"/i)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Archive current season" }));
    expect(screen.getByText("Past seasons (1)")).toBeVisible();
  });
});
