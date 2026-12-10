export const VERIFIED_CRITERIA_PATH = "/verified";

export const VERIFIED_BADGE_DISCLAIMER =
  "Stolla Verified confirms that metadata and contract links were reviewed against our public listing criteria. It is not an endorsement or investment advice.";

/**
 * Operator-maintained allowlist of reviewed flagship community IDs.
 * Additional IDs can be supplied via NEXT_PUBLIC_VERIFIED_COMMUNITIES (comma-separated).
 */
export const DEFAULT_VERIFIED_COMMUNITY_IDS: readonly string[] = [];

export function parseVerifiedAllowlist(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id) => id.length > 0);
}

export function getVerifiedCommunityIds(
  envValue: string | undefined = process.env.NEXT_PUBLIC_VERIFIED_COMMUNITIES,
): Set<string> {
  const combined = [
    ...DEFAULT_VERIFIED_COMMUNITY_IDS.map((id) => id.trim().toLowerCase()),
    ...parseVerifiedAllowlist(envValue),
  ];
  return new Set(combined);
}

export function isVerifiedCommunity(
  communityId: string | null | undefined,
  allowlist?: readonly string[] | Set<string>,
): boolean {
  if (!communityId) return false;
  const normalized = communityId.trim().toLowerCase();
  if (!normalized) return false;
  if (allowlist) {
    if (allowlist instanceof Set) {
      for (const item of allowlist) {
        if (item.trim().toLowerCase() === normalized) return true;
      }
      return false;
    }
    return allowlist.some((item) => item.trim().toLowerCase() === normalized);
  }
  return getVerifiedCommunityIds().has(normalized);
}
