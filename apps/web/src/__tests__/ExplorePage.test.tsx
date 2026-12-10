import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import type { Community, CommunityRegistry } from "@/lib/community/types";

const mocks = vi.hoisted(() => ({
  isCommunityFactoryConfigured: vi.fn(() => true),
  measureCommunityActivity: vi.fn(),
}));

vi.mock("@/lib/community/registry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/community/registry")>()),
  isCommunityFactoryConfigured: mocks.isCommunityFactoryConfigured,
}));

vi.mock("@/lib/community/explore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/community/explore")>()),
  measureCommunityActivity: mocks.measureCommunityActivity,
}));

import ExplorePage from "@/app/(app)/explore/page";

function community(id: string, name: string, governorContract: string): Community {
  return {
    record: {
      id,
      nftContract: "CNFT1",
      governorContract,
      creator: "GCREATOR",
      communityOwner: "GOWNER",
      createdAtLedger: 100,
      creationIndex: 1,
      metadataUri: "ipfs://cid",
      metadataHash: "ab".repeat(32),
      metadataSchemaVersion: 1,
    },
    metadata: {
      schemaVersion: 1,
      name,
      description: `${name} overview`,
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
}

describe("ExplorePage (#477)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isCommunityFactoryConfigured.mockReturnValue(true);
  });

  it("renders active communities ranked above zero-activity All communities without wallet", async () => {
    const c1 = community("aa".repeat(32), "Quiet Builders", "CGOV_1");
    const c2 = community("bb".repeat(32), "Busy Builders", "CGOV_2");
    const c3 = community("cc".repeat(32), "New Dormant", "CGOV_3");

    const registry: CommunityRegistry = {
      list: vi.fn().mockResolvedValue({
        communities: [c1, c2, c3],
        nextCursor: null,
        malformedRecords: 0,
      }),
      get: vi.fn(),
    };

    mocks.measureCommunityActivity.mockImplementation(async (gov: string) => {
      if (gov === "CGOV_2") {
        return { proposalCount: 4, recentVoteCount: 12, lastActivityAt: "2026-06-05T10:00:00Z" };
      }
      if (gov === "CGOV_1") {
        return { proposalCount: 1, recentVoteCount: 1, lastActivityAt: "2026-06-02T10:00:00Z" };
      }
      return { proposalCount: 0, recentVoteCount: 0, lastActivityAt: null };
    });

    render(
      <CommunityRegistryProvider registry={registry}>
        <ExplorePage />
      </CommunityRegistryProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Most active \(2\)/i })).toBeVisible(),
    );
    const headings = screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent);
    expect(headings).toEqual(["Busy Builders", "Quiet Builders", "New Dormant"]);
    expect(screen.getByRole("heading", { name: /All communities \(1\)/i })).toBeVisible();
  });

  it("shows recovery UI when factory is unavailable", async () => {
    mocks.isCommunityFactoryConfigured.mockReturnValue(false);
    const registry: CommunityRegistry = { list: vi.fn(), get: vi.fn() };

    render(
      <CommunityRegistryProvider registry={registry}>
        <ExplorePage />
      </CommunityRegistryProvider>,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Explore catalog unavailable/i })).toBeVisible(),
    );
    expect(screen.getByRole("button", { name: "Retry Explore" })).toBeVisible();
  });
});
