export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 48;

export const RESERVED_COMMUNITY_SLUGS = new Set([
  "about",
  "admin",
  "api",
  "app",
  "auth",
  "c",
  "communities",
  "community",
  "compare",
  "create",
  "delegates",
  "docs",
  "draft",
  "explore",
  "feed",
  "health",
  "help",
  "login",
  "mainnet",
  "new",
  "null",
  "privacy",
  "proposals",
  "readiness",
  "search",
  "settings",
  "stolla",
  "support",
  "terms",
  "undefined",
]);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STORAGE_KEY = "stolla:community-slugs:v1";

export function normalizeSlugInput(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateCommunitySlug(raw: string): string | null {
  const slug = normalizeSlugInput(raw);
  if (!slug) {
    return "Slug is required.";
  }
  if (slug.length < SLUG_MIN_LENGTH) {
    return `Slug must be at least ${SLUG_MIN_LENGTH} characters.`;
  }
  if (slug.length > SLUG_MAX_LENGTH) {
    return `Slug must be ${SLUG_MAX_LENGTH} characters or fewer.`;
  }
  if (!SLUG_PATTERN.test(slug)) {
    return "Slug can contain only lowercase letters, numbers, and single hyphens between segments.";
  }
  if (RESERVED_COMMUNITY_SLUGS.has(slug)) {
    return `Slug "${slug}" is reserved and cannot be claimed.`;
  }
  return null;
}

/** Reads mapping of normalized slug -> communityId. */
export function readCommunitySlugMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [slug, id] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof slug === "string" && typeof id === "string" && id.trim()) {
        out[normalizeSlugInput(slug)] = id;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeCommunitySlugMap(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function getCommunitySlug(communityId: string): string | null {
  const map = readCommunitySlugMap();
  for (const [slug, id] of Object.entries(map)) {
    if (id === communityId) return slug;
  }
  return null;
}

export function isCommunitySlugAvailable(
  rawSlug: string,
  forCommunityId?: string,
  extraExistingSlugs: Record<string, string> = {},
): { available: boolean; reason: string | null } {
  const slug = normalizeSlugInput(rawSlug);
  const validationError = validateCommunitySlug(slug);
  if (validationError) {
    return { available: false, reason: validationError };
  }
  const merged = { ...readCommunitySlugMap(), ...extraExistingSlugs };
  const ownerId = merged[slug];
  if (ownerId && ownerId !== forCommunityId) {
    return {
      available: false,
      reason: `Slug "${slug}" is already assigned to another community.`,
    };
  }
  return { available: true, reason: null };
}

/**
 * Claims or updates the canonical slug for a community. Rejects collisions with
 * other communities, reserved names, or invalid formatting.
 */
export function setCommunitySlug(
  communityId: string,
  rawSlug: string,
  extraExistingSlugs: Record<string, string> = {},
): string {
  const slug = normalizeSlugInput(rawSlug);
  const check = isCommunitySlugAvailable(slug, communityId, extraExistingSlugs);
  if (!check.available) {
    throw new Error(check.reason ?? "Invalid slug.");
  }

  const next = readCommunitySlugMap();
  for (const [existingSlug, mappedId] of Object.entries(next)) {
    if (mappedId === communityId && existingSlug !== slug) {
      delete next[existingSlug];
    }
  }
  next[slug] = communityId;
  writeCommunitySlugMap(next);
  return slug;
}

export type SlugResolution =
  | { kind: "slug-hit"; communityId: string; slug: string }
  | { kind: "id-fallback"; communityId: string; slug: string | null }
  | { kind: "miss" };

const HEX_COMMUNITY_ID = /^[0-9a-fA-F]{64}$/;

/**
 * Resolves a route segment (either `/c/{slug}` or legacy id) against the slug
 * overlay and known registry IDs.
 */
export function resolveCommunitySlugOrId(
  slugOrId: string,
  slugMap: Record<string, string> = readCommunitySlugMap(),
  knownCommunityIds: readonly string[] = [],
): SlugResolution {
  const normalized = normalizeSlugInput(slugOrId);
  if (!normalized) return { kind: "miss" };

  if (normalized in slugMap) {
    const communityId = slugMap[normalized];
    return { kind: "slug-hit", communityId, slug: normalized };
  }

  const raw = slugOrId.trim();
  if (knownCommunityIds.includes(raw) || HEX_COMMUNITY_ID.test(raw)) {
    const existingSlug =
      Object.entries(slugMap).find(([, id]) => id === raw)?.[0] ?? null;
    return { kind: "id-fallback", communityId: raw, slug: existingSlug };
  }

  return { kind: "miss" };
}

/** Canonical relative path, preferring `/c/{slug}` when configured. */
export function canonicalCommunityPath(
  communityId: string,
  slug?: string | null,
): string {
  const cleanSlug = slug ? normalizeSlugInput(slug) : getCommunitySlug(communityId);
  if (cleanSlug && !validateCommunitySlug(cleanSlug)) {
    return `/c/${encodeURIComponent(cleanSlug)}`;
  }
  return `/communities/${encodeURIComponent(communityId)}`;
}

export function buildCommunityMetaTags(input: {
  communityId: string;
  name: string;
  description: string;
  origin: string;
  slug?: string | null;
}) {
  const canonicalUrl = `${input.origin.replace(/\/$/, "")}${canonicalCommunityPath(
    input.communityId,
    input.slug,
  )}`;
  return {
    canonicalUrl,
    ogUrl: canonicalUrl,
    ogTitle: input.name,
    ogDescription: input.description,
  };
}
