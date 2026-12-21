import { describe, expect, it } from "vitest";
import { PROPOSAL_METADATA_PREFIX } from "./constants";
import { LEGACY_PROPOSAL_DESCRIPTION } from "./fixtures";
import {
  parseProposalDescription,
  proposalDiscussionUrl,
  proposalSummary,
  proposalTitle,
} from "./parse";
import { VERSIONED_PROPOSAL_DESCRIPTION, VERSIONED_PROPOSAL_DRAFT } from "./fixtures";
import { serializeProposalMetadata } from "./serialize";

describe("proposal metadata parsing", () => {
  it("keeps legacy free text readable", () => {
    expect(parseProposalDescription(LEGACY_PROPOSAL_DESCRIPTION)).toEqual({
      kind: "legacy",
      metadata: null,
      raw: LEGACY_PROPOSAL_DESCRIPTION,
    });
    expect(proposalTitle(LEGACY_PROPOSAL_DESCRIPTION)).toBeNull();
    expect(proposalSummary(LEGACY_PROPOSAL_DESCRIPTION)).toBe(
      LEGACY_PROPOSAL_DESCRIPTION,
    );
  });

  it.each([
    "not-json",
    '{"version":2,"title":"x","summary":"y","body":"z","discussionUrl":null}',
    '{"version":1,"title":"","summary":"y","body":"z","discussionUrl":null}',
    '{"version":1,"title":"x","summary":"y","body":"z","discussionUrl":null,"extra":true}',
  ])("treats malformed or unknown envelopes as safe plain text", (payload) => {
    const raw = `${PROPOSAL_METADATA_PREFIX}${payload}`;
    expect(parseProposalDescription(raw)).toEqual({
      kind: "legacy",
      metadata: null,
      raw,
    });
  });

  it("returns a safe discussion URL only for versioned envelopes", () => {
    expect(proposalDiscussionUrl(VERSIONED_PROPOSAL_DESCRIPTION)).toBe(
      VERSIONED_PROPOSAL_DRAFT.discussionUrl,
    );
    expect(
      proposalDiscussionUrl(
        serializeProposalMetadata({ ...VERSIONED_PROPOSAL_DRAFT, discussionUrl: null }),
      ),
    ).toBeNull();
    expect(proposalDiscussionUrl(LEGACY_PROPOSAL_DESCRIPTION)).toBeNull();
    expect(proposalDiscussionUrl(null)).toBeNull();
  });

  it("treats an older envelope missing discussionUrl as readable legacy text", () => {
    const raw = `${PROPOSAL_METADATA_PREFIX}${JSON.stringify({
      version: 1,
      title: "Older envelope",
      summary: "Written before discussion URLs existed.",
      body: "Voters can still read this proposal.",
    })}`;
    expect(parseProposalDescription(raw)).toEqual({
      kind: "legacy",
      metadata: null,
      raw,
    });
    expect(proposalDiscussionUrl(raw)).toBeNull();
  });
});
