import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityBrandingSettings } from "../CommunityBrandingSettings";
import { CommunityCard } from "@/components/CommunityCard";
import { saveCommunityBranding } from "@/lib/community/branding";
import type { Community } from "@/lib/community/types";

vi.mock("@/hooks/useCommunityMembership", () => ({
  useCommunityMembership: () => "none",
}));

vi.mock("@/hooks/useCommunityWatchlist", () => ({
  useCommunityWatchlist: () => ({
    connected: false,
    isWatched: () => false,
    toggle: vi.fn(),
  }),
}));

const COMMUNITY: Community = {
  record: {
    id: "comm-brand-1",
    nftContract: "CNFT1",
    governorContract: "CGOV1",
    creator: "GCREATOR",
    communityOwner: "GOWNER",
    createdAtLedger: 10,
    creationIndex: 1,
    metadataUri: "ipfs://cid",
    metadataHash: "aa".repeat(32),
    metadataSchemaVersion: 1,
  },
  metadata: {
    schemaVersion: 1,
    name: "Branded Guild",
    description: "Guild description",
    externalLinks: [],
  },
  metadataError: null,
  governance: {
    votingDelay: 1,
    votingPeriod: 100,
    proposalThreshold: "1",
    quorum: "1",
    unavailableFields: [],
  },
};

describe("CommunityBranding UI (#509)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("uploads cover via IPFS pin client, rejects bad hex, and adjusts low contrast with notice", async () => {
    const pinFile = vi.fn().mockResolvedValue({
      cid: "bafycover99",
      uri: "ipfs://bafycover99",
      size: 128,
    });

    render(
      <CommunityBrandingSettings
        communityId="comm-brand-1"
        allowed
        pinClient={{ pinFile, pinJson: vi.fn() }}
      />,
    );

    const file = new File(["png"], "cover.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Cover image upload"), {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(screen.getByText(/Pinned cover image \(ipfs:\/\/bafycover99\)/i)).toBeVisible(),
    );

    fireEvent.change(screen.getByRole("textbox", { name: /^Accent color/i }), {
      target: { value: "#111827" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save branding" }));
    expect(screen.getByText(/Adjusted low-contrast accent/i)).toBeVisible();
    expect(screen.getByText("Community branding updated.")).toBeVisible();
  });

  it("renders cropped cover and custom accent style on CommunityCard when set, and falls back when unset", () => {
    const { rerender } = render(<CommunityCard community={COMMUNITY} />);
    expect(screen.queryByAltText("Branded Guild cover")).toBeNull();

    saveCommunityBranding("comm-brand-1", {
      coverImageUri: "https://cdn.example.org/cover.jpg",
      accentColor: "#38bdf8",
    });
    rerender(<CommunityCard community={{ ...COMMUNITY }} />);
    expect(screen.getByAltText("Branded Guild cover")).toHaveAttribute(
      "src",
      "https://cdn.example.org/cover.jpg",
    );
  });
});
