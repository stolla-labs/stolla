import { beforeEach, describe, expect, it } from "vitest";
import {
  buildCommunityMetaTags,
  canonicalCommunityPath,
  getCommunitySlug,
  isCommunitySlugAvailable,
  resolveCommunitySlugOrId,
  setCommunitySlug,
  validateCommunitySlug,
} from "./slugs";
import { buildCommunityInviteUrl } from "./invite";

const ID_A = "aa".repeat(32);
const ID_B = "bb".repeat(32);

describe("community slugs (#478)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("validates charset, length, and reserved slugs with plain messages", () => {
    expect(validateCommunitySlug("")).toMatch(/required/i);
    expect(validateCommunitySlug("ab")).toMatch(/at least 3/i);
    expect(validateCommunitySlug("bad slug!")).toMatch(/lowercase letters/i);
    expect(validateCommunitySlug("explore")).toMatch(/reserved/i);
    expect(validateCommunitySlug("alpha-builders")).toBeNull();
  });

  it("prevents slug collisions across communities and allows owner update", () => {
    expect(setCommunitySlug(ID_A, " Alpha-DAO ")).toBe("alpha-dao");
    expect(getCommunitySlug(ID_A)).toBe("alpha-dao");

    const checkOther = isCommunitySlugAvailable("alpha-dao", ID_B);
    expect(checkOther.available).toBe(false);
    expect(checkOther.reason).toMatch(/already assigned/i);
    expect(() => setCommunitySlug(ID_B, "alpha-dao")).toThrow(/already assigned/i);

    expect(setCommunitySlug(ID_A, "alpha-v2")).toBe("alpha-v2");
    expect(isCommunitySlugAvailable("alpha-dao", ID_B).available).toBe(true);
  });

  it("resolves slug hits, legacy hex IDs, and misses correctly", () => {
    setCommunitySlug(ID_A, "stellar-guild");

    expect(resolveCommunitySlugOrId("stellar-guild")).toEqual({
      kind: "slug-hit",
      communityId: ID_A,
      slug: "stellar-guild",
    });
    expect(resolveCommunitySlugOrId(ID_A)).toEqual({
      kind: "id-fallback",
      communityId: ID_A,
      slug: "stellar-guild",
    });
    expect(resolveCommunitySlugOrId("unknown-slug")).toEqual({ kind: "miss" });
  });

  it("prefers /c/{slug} for canonical paths, meta tags, and invite URLs when set", () => {
    expect(canonicalCommunityPath(ID_A)).toBe(`/communities/${ID_A}`);
    expect(buildCommunityInviteUrl(ID_A, "https://stolla.xyz")).toBe(
      `https://stolla.xyz/communities/${ID_A}?invite=1`,
    );

    setCommunitySlug(ID_A, "builders");
    expect(canonicalCommunityPath(ID_A)).toBe("/c/builders");
    expect(buildCommunityInviteUrl(ID_A, "https://stolla.xyz")).toBe(
      "https://stolla.xyz/c/builders?invite=1",
    );
    expect(
      buildCommunityMetaTags({
        communityId: ID_A,
        name: "Builders",
        description: "Desc",
        origin: "https://stolla.xyz",
      }),
    ).toMatchObject({
      canonicalUrl: "https://stolla.xyz/c/builders",
      ogUrl: "https://stolla.xyz/c/builders",
    });
  });
});
