import { describe, expect, it, vi, beforeEach } from "vitest";
import { buildCommunityRssXml, escapeXml, RSS_MAX_ITEMS } from "./rss";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";

const registryMock = vi.hoisted(() => ({
  getCommunity: vi.fn(),
  getProposalEvents: vi.fn(),
  decodeProposalEvent: vi.fn(),
}));

vi.mock("@/lib/community/registry", () => ({
  getCommunity: registryMock.getCommunity,
}));

vi.mock("@/lib/proposal-events/query", () => ({
  getProposalEvents: registryMock.getProposalEvents,
}));

vi.mock("@/lib/proposal-events/decode", () => ({
  decodeProposalEvent: registryMock.decodeProposalEvent,
}));

import { GET } from "@/app/(app)/communities/[id]/feed.xml/route";

describe("community RSS feed (#500)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("escapes XML special characters and enforces the 50-item cap", () => {
    expect(escapeXml(`A & B <tag> "quote" 'single'`)).toBe(
      "A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;single&apos;",
    );

    const many = Array.from({ length: 65 }, (_, i) => ({
      id: `${String(i).padStart(2, "0")}`.repeat(32),
      description: serializeProposalMetadata({
        title: `Proposal #${i} & <Test>`,
        summary: "Summary text",
        body: "Body copy",
        discussionUrl: null,
      }),
      stateLabel: "Active",
      pubDate: "2026-06-01T12:00:00Z",
    }));

    const xml = buildCommunityRssXml({
      communityId: "comm-1",
      communityName: "Alpha & Beta <DAO>",
      communityDescription: "Test feed",
      siteOrigin: "https://stolla.xyz/",
      proposals: many,
    });

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml.match(/<item>/g)?.length).toBe(RSS_MAX_ITEMS);
    expect(xml).toContain("Alpha &amp; Beta &lt;DAO&gt;");
    expect(xml).toContain("Proposal #0 &amp; &lt;Test&gt; [Active]");
    expect(xml).toContain("https://stolla.xyz/communities/comm-1/proposals/");
  });

  it("produces valid empty XML without authentication when a community has no proposals", async () => {
    registryMock.getCommunity.mockResolvedValue({
      status: "found",
      community: {
        record: { id: "comm-empty", governorContract: "CGOV1" },
        metadata: { name: "Fresh DAO", description: "Brand new", externalLinks: [] },
      },
    });
    registryMock.getProposalEvents.mockResolvedValue({ events: [], cursor: "" });

    const res = await GET(new Request("https://stolla.xyz/communities/comm-empty/feed.xml"), {
      params: Promise.resolve({ id: "comm-empty" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/rss+xml");
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    const body = await res.text();
    expect(body).toContain("<channel>");
    expect(body).not.toContain("<item>");
  });

  it("returns 404 when the community does not exist", async () => {
    registryMock.getCommunity.mockResolvedValue({ status: "not-found" });

    const res = await GET(new Request("https://stolla.xyz/communities/missing/feed.xml"), {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(res.status).toBe(404);
  });
});
