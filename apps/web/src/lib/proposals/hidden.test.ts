import { beforeEach, describe, expect, it } from "vitest";
import {
  canModerateProposalVisibility,
  filterVisibleProposals,
  getHiddenProposalRecord,
  hideProposal,
  readHiddenProposals,
  unhideProposal,
} from "./hidden";

const GOV = "CGOV123";
const OWNER = "GOWNER123";
const OTHER = "GOTHER456";

describe("hidden proposals overlay (#514)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("enforces community-owner permission on hide and unhide", () => {
    expect(canModerateProposalVisibility(OWNER, OWNER)).toBe(true);
    expect(canModerateProposalVisibility(OTHER, OWNER)).toBe(false);
    expect(canModerateProposalVisibility(null, OWNER)).toBe(false);

    expect(() =>
      hideProposal(GOV, {
        proposalId: "aa".repeat(32),
        actorAddress: OTHER,
        communityOwner: OWNER,
      }),
    ).toThrow(/Only the community owner/i);

    const hidden = hideProposal(GOV, {
      proposalId: "aa".repeat(32),
      actorAddress: OWNER,
      communityOwner: OWNER,
      reason: "Duplicate spam",
      nowIso: "2026-06-01T12:00:00.000Z",
    });
    expect(hidden["aa".repeat(32)]).toEqual({
      proposalId: "aa".repeat(32),
      hiddenBy: OWNER,
      hiddenAt: "2026-06-01T12:00:00.000Z",
      reason: "Duplicate spam",
    });

    expect(() =>
      unhideProposal(GOV, {
        proposalId: "aa".repeat(32),
        actorAddress: OTHER,
        communityOwner: OWNER,
      }),
    ).toThrow(/Only the community owner/i);
  });

  it("excludes hidden proposals by default and reveals them when showHidden is true", () => {
    const proposals = [{ id: "11".repeat(32) }, { id: "22".repeat(32) }];
    hideProposal(GOV, {
      proposalId: "11".repeat(32),
      actorAddress: OWNER,
      communityOwner: OWNER,
    });

    const hiddenMap = readHiddenProposals(GOV);
    expect(filterVisibleProposals(proposals, hiddenMap, false)).toEqual([
      { id: "22".repeat(32) },
    ]);
    expect(filterVisibleProposals(proposals, hiddenMap, true)).toEqual(proposals);
    expect(getHiddenProposalRecord(GOV, "11".repeat(32))?.hiddenBy).toBe(OWNER);

    unhideProposal(GOV, {
      proposalId: "11".repeat(32),
      actorAddress: OWNER,
      communityOwner: OWNER,
    });
    expect(filterVisibleProposals(proposals, readHiddenProposals(GOV), false)).toEqual(
      proposals,
    );
  });
});
