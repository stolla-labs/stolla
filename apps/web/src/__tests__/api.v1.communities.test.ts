import { beforeEach, describe, expect, it, vi } from "vitest";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";
import { resetPublicApiRateLimits } from "@/lib/api/publicReadApi";

const apiMocks = vi.hoisted(() => ({
  getCommunity: vi.fn(),
  getProposalEvents: vi.fn(),
  decodeProposalEvent: vi.fn(),
}));

vi.mock("@/lib/community/registry", () => ({
  getCommunity: apiMocks.getCommunity,
}));

vi.mock("@/lib/proposal-events/query", () => ({
  getProposalEvents: apiMocks.getProposalEvents,
}));

vi.mock("@/lib/proposal-events/decode", () => ({
  decodeProposalEvent: apiMocks.decodeProposalEvent,
}));

import { GET as getCommunityApi } from "@/app/api/v1/communities/[id]/route";
import { GET as getProposalsApi } from "@/app/api/v1/communities/[id]/proposals/route";
import { GET as getProposalDetailApi } from "@/app/api/v1/communities/[id]/proposals/[pid]/route";

const CID = "aa".repeat(32);
const PID = "bb".repeat(32);

const COMMUNITY_FIXTURE = {
  record: {
    id: CID,
    nftContract: "CNFT1",
    governorContract: "CGOV1",
    timelockContract: "CTIME1",
    creator: "GCREATOR",
    communityOwner: "GOWNER",
    createdAtLedger: 100,
    creationIndex: 1,
    metadataUri: "ipfs://cid",
    metadataHash: "cc".repeat(32),
    metadataSchemaVersion: 1,
  },
  metadata: {
    schemaVersion: 1,
    name: "Alpha Guild",
    description: "Governance guild",
    externalLinks: [{ label: "Docs", url: "https://docs.alpha.org" }],
  },
  metadataError: null,
  governance: {
    votingDelay: 10,
    votingPeriod: 100,
    proposalThreshold: "1",
    quorum: "5",
    unavailableFields: [],
  },
  activity: "active",
  webhookUrl: "https://hooks.slack.com/secret-should-never-leak",
};

describe("Public read-only API v1 (#506)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPublicApiRateLimits();
  });

  it("returns sanitized community JSON with cache headers and no secret/webhook leaks", async () => {
    apiMocks.getCommunity.mockResolvedValue({
      status: "found",
      community: COMMUNITY_FIXTURE,
    });

    const res = await getCommunityApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}`),
      { params: Promise.resolve({ id: CID }) },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    const json = await res.json();
    expect(json).toMatchObject({
      apiVersion: "v1",
      id: CID,
      name: "Alpha Guild",
      contracts: { nftContract: "CNFT1", governorContract: "CGOV1" },
    });
    expect(JSON.stringify(json)).not.toContain("hooks.slack.com");
    expect(json).not.toHaveProperty("webhookUrl");
  });

  it("returns proposal list and single proposal detail, or 404 when missing", async () => {
    apiMocks.getCommunity.mockResolvedValue({
      status: "found",
      community: COMMUNITY_FIXTURE,
    });
    apiMocks.getProposalEvents.mockResolvedValue({
      events: [{ id: "ev-1", ledgerClosedAt: "2026-06-01T00:00:00Z" }],
      cursor: "",
    });
    apiMocks.decodeProposalEvent.mockReturnValue({
      ok: true,
      event: {
        kind: "proposal_created",
        proposalId: PID,
        proposer: "GPROPOSER",
        voteSnapshot: 120,
        voteEnd: 220,
        description: serializeProposalMetadata({
          title: "Fund Infra",
          summary: "Upgrade nodes",
          body: "Details",
          discussionUrl: "https://forum.alpha.org/t/1",
        }),
      },
    });

    const listRes = await getProposalsApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}/proposals`),
      { params: Promise.resolve({ id: CID }) },
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.proposals).toHaveLength(1);
    expect(listBody.proposals[0]).toMatchObject({
      id: PID,
      title: "Fund Infra",
      discussionUrl: "https://forum.alpha.org/t/1",
    });

    const detailRes = await getProposalDetailApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}/proposals/${PID}`),
      { params: Promise.resolve({ id: CID, pid: PID }) },
    );
    expect(detailRes.status).toBe(200);

    const missingPidRes = await getProposalDetailApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}/proposals/${"99".repeat(32)}`),
      { params: Promise.resolve({ id: CID, pid: "99".repeat(32) }) },
    );
    expect(missingPidRes.status).toBe(404);
  });

  it("maps unknown community to 404 and degraded registry/RPC to 503", async () => {
    apiMocks.getCommunity.mockResolvedValueOnce({ status: "not-found" });
    const notFound = await getCommunityApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}`),
      { params: Promise.resolve({ id: CID }) },
    );
    expect(notFound.status).toBe(404);

    apiMocks.getCommunity.mockRejectedValueOnce(new Error("RPC unreachable"));
    const unavailable = await getCommunityApi(
      new Request(`https://stolla.xyz/api/v1/communities/${CID}`),
      { params: Promise.resolve({ id: CID }) },
    );
    expect(unavailable.status).toBe(503);
  });
});
