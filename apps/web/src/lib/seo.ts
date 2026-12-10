import type { Metadata, MetadataRoute } from "next";
import { loadProposalIndex } from "@/lib/proposal-index/load";
import { listCommunities, getCommunity, isCommunityFactoryConfigured } from "@/lib/community/registry";
import type { Community, CommunityRegistryPage } from "@/lib/community/types";

export const DEFAULT_SITE_ORIGIN = "https://stolla.xyz";

export const PUBLIC_STATIC_PATHS = [
  "/",
  "/communities",
  "/proposals",
  "/privacy",
] as const;

export const PRIVATE_ROUTE_PATTERNS = [
  "/api",
  "/settings",
  "/settings/readiness",
  "/communities/create",
  "/communities/draft",
  "/communities/draft/preview",
  "/community/new",
] as const;

export interface SeoCommunityTarget {
  id: string;
  slug?: string | null;
  name?: string | null;
  description?: string | null;
  governorContract?: string | null;
}

export interface SitemapProposalRef {
  governorContractId: string;
  proposalId: string;
}

export interface GenerateSitemapOptions {
  origin?: string;
  listPage?: (cursor: number | null, limit: number) => Promise<CommunityRegistryPage>;
  listProposals?: () => Promise<SitemapProposalRef[]>;
  maxPages?: number;
  pageSize?: number;
  now?: Date;
}

/** Resolve canonical site origin from env or safe default without trailing slash. */
export function resolveSiteOrigin(): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_URL?.trim() ? `https://${process.env.VERCEL_URL.trim()}` : "");
  const raw = configured || DEFAULT_SITE_ORIGIN;
  return raw.replace(/\/+$/, "");
}

/** Normalize an arbitrary string into a URL-safe slug, returning null if empty. */
export function normalizeSeoSlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const normalized = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized.length > 0 ? normalized : null;
}

/** Exclude gated operator, readiness, settings, draft, create, and API routes. */
export function isPublicSeoPath(pathname: string): boolean {
  const clean = pathname.split("?")[0]?.split("#")[0] || "/";
  if (
    PRIVATE_ROUTE_PATTERNS.some(
      (prefix) => clean === prefix || clean.startsWith(`${prefix}/`),
    )
  ) {
    return false;
  }
  if (/^\/communities\/[^/]+\/settings(?:\/|$)/.test(clean)) {
    return false;
  }
  if (/^\/community\/[^/]+\/settings(?:\/|$)/.test(clean)) {
    return false;
  }
  return true;
}

/** Canonical community path, preferring a valid slug over raw factory hex ID. */
export function canonicalCommunityPath(community: SeoCommunityTarget): string {
  const slug = normalizeSeoSlug(community.slug);
  return `/communities/${encodeURIComponent(slug ?? community.id)}`;
}

/** Canonical public proposal path nested under its canonical community URL. */
export function canonicalProposalPath(
  community: SeoCommunityTarget,
  proposalId: string,
): string {
  return `${canonicalCommunityPath(community)}/proposals/${encodeURIComponent(proposalId)}`;
}

export function buildCommunityMetadata({
  community,
  section,
  origin = resolveSiteOrigin(),
}: {
  community: SeoCommunityTarget | null;
  section?: "overview" | "proposals";
  origin?: string;
}): Metadata {
  if (!community) {
    const title =
      section === "proposals"
        ? "Community Proposals | Stolla"
        : "Community | Stolla";
    return {
      title,
      description: "Explore NFT-gated DAO governance communities and proposals on Stolla.",
    };
  }

  const displayName = community.name?.trim() || "Stolla Community";
  const path =
    section === "proposals"
      ? `${canonicalCommunityPath(community)}/proposals`
      : canonicalCommunityPath(community);
  const canonical = `${origin.replace(/\/+$/, "")}${path}`;
  const title =
    section === "proposals"
      ? `${displayName} Proposals | Stolla`
      : `${displayName} | Stolla`;
  const description =
    community.description?.trim() ||
    (section === "proposals"
      ? `Browse governance proposals, quorum progress, and votes for ${displayName} on Stolla.`
      : `Governance overview, voting rules, and active proposals for ${displayName} on Stolla.`);

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
    },
  };
}

export function buildNoIndexMetadata(title: string): Metadata {
  return {
    title: `${title} | Stolla`,
    robots: { index: false, follow: false, nocache: true },
  };
}

/** Resolve community SEO fields without throwing when RPC or factory is unavailable. */
export async function loadCommunitySeoMetadata(
  communityId: string,
  section: "overview" | "proposals" = "overview",
): Promise<Metadata> {
  if (!isCommunityFactoryConfigured()) {
    return buildCommunityMetadata({ community: null, section });
  }
  try {
    const result = await getCommunity(communityId);
    if (result.status !== "found") {
      return buildCommunityMetadata({ community: null, section });
    }
    return buildCommunityMetadata({
      community: communityTargetFromRecord(result.community),
      section,
    });
  } catch {
    return buildCommunityMetadata({ community: null, section });
  }
}

export function buildRobotsRules(origin: string = resolveSiteOrigin()): MetadataRoute.Robots {
  const cleanOrigin = origin.replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/communities", "/proposals", "/privacy"],
        disallow: [
          "/api/",
          "/settings",
          "/settings/",
          "/communities/create",
          "/communities/draft",
          "/communities/*/settings",
          "/community/new",
        ],
      },
    ],
    sitemap: `${cleanOrigin}/sitemap.xml`,
    host: cleanOrigin,
  };
}

async function defaultListPage(
  cursor: number | null,
  limit: number,
): Promise<CommunityRegistryPage> {
  if (!isCommunityFactoryConfigured()) {
    return { communities: [], nextCursor: null, malformedRecords: 0 };
  }
  return listCommunities(cursor, limit);
}

async function defaultListProposals(origin: string): Promise<SitemapProposalRef[]> {
  try {
    const base =
      process.env.NEXT_PUBLIC_PROPOSAL_INDEX_URL?.trim() ||
      `${origin.replace(/\/+$/, "")}/proposal-index.json`;
    const result = await loadProposalIndex(fetch, base);
    if (result.status !== "ok") return [];
    return result.snapshot.records.map((r) => ({
      governorContractId: r.governorContractId,
      proposalId: r.proposalId,
    }));
  } catch {
    return [];
  }
}

function communityTargetFromRecord(community: Community): SeoCommunityTarget {
  const maybeSlug = (community.metadata as (typeof community.metadata & { slug?: string }) | null)?.slug;
  return {
    id: community.record.id,
    slug: maybeSlug ?? null,
    name: community.metadata?.name ?? null,
    description: community.metadata?.description ?? null,
    governorContract: community.record.governorContract,
  };
}

/** Build deduplicated public sitemap entries paginated across the factory registry. */
export async function generateSitemapEntries(
  options: GenerateSitemapOptions = {},
): Promise<MetadataRoute.Sitemap> {
  const origin = (options.origin ?? resolveSiteOrigin()).replace(/\/+$/, "");
  const listPage = options.listPage ?? defaultListPage;
  const listProposals = options.listProposals ?? (() => defaultListProposals(origin));
  const maxPages = options.maxPages ?? 25;
  const pageSize = options.pageSize ?? 24;
  const now = options.now ?? new Date();

  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];

  const addPath = (
    path: string,
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"],
    priority: number,
  ) => {
    if (!isPublicSeoPath(path)) return;
    const url = `${origin}${path === "/" ? "" : path}`;
    if (seen.has(url)) return;
    seen.add(url);
    entries.push({ url, lastModified: now, changeFrequency, priority });
  };

  for (const staticPath of PUBLIC_STATIC_PATHS) {
    addPath(
      staticPath,
      staticPath === "/" ? "daily" : staticPath === "/privacy" ? "monthly" : "hourly",
      staticPath === "/" ? 1 : staticPath === "/privacy" ? 0.3 : 0.8,
    );
  }

  const liveCommunities: Community[] = [];
  let cursor: number | null = null;
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    let page: CommunityRegistryPage;
    try {
      page = await listPage(cursor, pageSize);
    } catch {
      break;
    }

    for (const community of page.communities) {
      if (community.activity === "archived") continue;
      liveCommunities.push(community);
      const target = communityTargetFromRecord(community);
      const basePath = canonicalCommunityPath(target);
      addPath(basePath, "daily", 0.7);
      addPath(`${basePath}/proposals`, "hourly", 0.6);
    }

    if (page.nextCursor === null || page.nextCursor === cursor) {
      break;
    }
    cursor = page.nextCursor;
  }

  const byGovernor = new Map<string, SeoCommunityTarget>();
  for (const community of liveCommunities) {
    byGovernor.set(
      community.record.governorContract,
      communityTargetFromRecord(community),
    );
  }

  const proposals = await listProposals().catch(() => []);
  for (const prop of proposals) {
    const community = byGovernor.get(prop.governorContractId);
    if (!community) continue;
    addPath(canonicalProposalPath(community, prop.proposalId), "hourly", 0.6);
  }

  return entries;
}
