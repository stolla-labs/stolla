import { describe, expect, it, vi } from "vitest";
import {
  buildCommunityMetadata,
  buildRobotsRules,
  canonicalCommunityPath,
  canonicalProposalPath,
  generateSitemapEntries,
  isPublicSeoPath,
} from "./seo";
import type { Community } from "@/lib/community/types";

function makeCommunity(id: string, name: string, options?: { slug?: string; activity?: "active" | "paused" | "archived"; governor?: string }): Community {
  return {
    record: {
      id,
      nftContract: `CNFT_${id}`,
      governorContract: options?.governor ?? `CGOV_${id}`,
      creator: "GCREATOR",
      communityOwner: "GOWNER",
      createdAtLedger: 100,
      creationIndex: 1,
      metadataUri: `ipfs://meta-${id}`,
      metadataHash: "a".repeat(64),
      metadataSchemaVersion: 1,
    },
    metadata: {
      schemaVersion: 1,
      name,
      description: `${name} governance community.`,
      externalLinks: [],
      ...(options?.slug ? { slug: options.slug } : {}),
    } as Community["metadata"],
    metadataError: null,
    governance: {
      votingDelay: 10,
      votingPeriod: 100,
      proposalThreshold: "1",
      quorum: "2",
      unavailableFields: [],
    },
    activity: options?.activity ?? "active",
  };
}

describe("SEO & Sitemap utilities", () => {
  it("excludes private, settings, readiness, create, draft, and api routes", () => {
    expect(isPublicSeoPath("/")).toBe(true);
    expect(isPublicSeoPath("/communities")).toBe(true);
    expect(isPublicSeoPath("/communities/stellar-builders")).toBe(true);
    expect(isPublicSeoPath("/communities/stellar-builders/proposals")).toBe(true);
    expect(isPublicSeoPath("/proposals")).toBe(true);
    expect(isPublicSeoPath("/privacy")).toBe(true);

    expect(isPublicSeoPath("/settings")).toBe(false);
    expect(isPublicSeoPath("/settings/readiness")).toBe(false);
    expect(isPublicSeoPath("/communities/abc/settings")).toBe(false);
    expect(isPublicSeoPath("/communities/create")).toBe(false);
    expect(isPublicSeoPath("/communities/draft/preview")).toBe(false);
    expect(isPublicSeoPath("/community/new")).toBe(false);
    expect(isPublicSeoPath("/api/health")).toBe(false);
  });

  it("prefers sanitized slugs over factory IDs in canonical URLs", () => {
    expect(canonicalCommunityPath({ id: "0".repeat(64), slug: "Stellar Builders!" })).toBe(
      "/communities/stellar-builders",
    );
    expect(canonicalCommunityPath({ id: "a".repeat(64), slug: null })).toBe(
      `/communities/${"a".repeat(64)}`,
    );
    expect(
      canonicalProposalPath({ id: "0".repeat(64), slug: "dao-one" }, "42"),
    ).toBe("/communities/dao-one/proposals/42");
  });

  it("paginates factory communities, omits archived communities, and includes public proposals", async () => {
    const c1 = makeCommunity("1".repeat(64), "Orbit Builders", {
      slug: "orbit-builders",
      governor: "CGOV_ORBIT",
    });
    const c2 = makeCommunity("2".repeat(64), "Solstice DAO", {
      governor: "CGOV_SOLSTICE",
    });
    const archived = makeCommunity("3".repeat(64), "Legacy Club", {
      slug: "legacy-club",
      activity: "archived",
      governor: "CGOV_ARCHIVED",
    });

    const listPage = vi
      .fn()
      .mockResolvedValueOnce({
        communities: [c1],
        nextCursor: 1,
        malformedRecords: 0,
      })
      .mockResolvedValueOnce({
        communities: [c2, archived],
        nextCursor: null,
        malformedRecords: 0,
      });

    const entries = await generateSitemapEntries({
      origin: "https://app.stolla.xyz/",
      listPage,
      listProposals: async () => [
        { governorContractId: "CGOV_ORBIT", proposalId: "7" },
        { governorContractId: "CGOV_ARCHIVED", proposalId: "99" },
      ],
    });

    expect(listPage).toHaveBeenCalledTimes(2);
    const urls = entries.map((e) => e.url);

    expect(urls).toContain("https://app.stolla.xyz");
    expect(urls).toContain("https://app.stolla.xyz/communities");
    expect(urls).toContain("https://app.stolla.xyz/proposals");
    expect(urls).toContain("https://app.stolla.xyz/communities/orbit-builders");
    expect(urls).toContain("https://app.stolla.xyz/communities/orbit-builders/proposals");
    expect(urls).toContain("https://app.stolla.xyz/communities/orbit-builders/proposals/7");
    expect(urls).toContain(`https://app.stolla.xyz/communities/${"2".repeat(64)}`);

    expect(urls.some((u) => u.includes("legacy-club"))).toBe(false);
    expect(urls.some((u) => u.includes("/proposals/99"))).toBe(false);
    expect(urls.some((u) => u.includes("readiness") || u.includes("settings"))).toBe(false);
  });

  it("builds unique community metadata containing the community name and canonical URL", () => {
    const meta = buildCommunityMetadata({
      community: {
        id: "a".repeat(64),
        slug: "orbit-guild",
        name: "Orbit Guild",
        description: "Open treasury DAO on Stellar.",
      },
      origin: "https://stolla.xyz",
    });

    expect(meta.title).toBe("Orbit Guild | Stolla");
    expect(meta.description).toBe("Open treasury DAO on Stellar.");
    expect(meta.alternates?.canonical).toBe("https://stolla.xyz/communities/orbit-guild");
  });

  it("generates robots rules allowing public routes, blocking operator routes, and linking sitemap", () => {
    const robots = buildRobotsRules("https://stolla.xyz/");
    const rules = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
    expect(rules.allow).toContain("/communities");
    expect(rules.disallow).toContain("/settings");
    expect(rules.disallow).toContain("/communities/*/settings");
    expect(robots.sitemap).toBe("https://stolla.xyz/sitemap.xml");
  });
});
