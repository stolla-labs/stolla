import {
  PROPOSAL_METADATA_LIMITS,
  PROPOSAL_METADATA_PREFIX,
  PROPOSAL_METADATA_V2_PREFIX,
  PROPOSAL_METADATA_V3_PREFIX,
} from "./constants";
import type {
  ParsedProposalDescription,
  ProposalMetadataDraft,
} from "./types";
import {
  coAuthorsOf,
  hasProposalMetadataErrors,
  normalizeProposalMetadataDraft,
  supersedesOf,
  validateProposalMetadataDraft,
} from "./validation";

type EnvelopeVersion = 1 | 2 | 3;

const ENVELOPE_KEYS: Record<EnvelopeVersion, readonly string[]> = {
  1: ["version", "title", "summary", "body", "discussionUrl"],
  2: ["version", "title", "summary", "body", "discussionUrl", "supersedes"],
  3: [
    "version",
    "title",
    "summary",
    "body",
    "discussionUrl",
    "supersedes",
    "coAuthors",
  ],
};

function isCoAuthorShape(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return (
    keys.length === 2 &&
    keys.includes("address") &&
    keys.includes("label") &&
    typeof record.address === "string" &&
    (record.label === null || typeof record.label === "string")
  );
}

function isExactEnvelopeShape(
  value: unknown,
  version: EnvelopeVersion,
): value is ProposalMetadataDraft & { version: EnvelopeVersion } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  const expected = ENVELOPE_KEYS[version];
  if (
    keys.length !== expected.length ||
    !keys.every((key) => expected.includes(key)) ||
    record.version !== version ||
    typeof record.title !== "string" ||
    typeof record.summary !== "string" ||
    typeof record.body !== "string" ||
    (record.discussionUrl !== null && typeof record.discussionUrl !== "string")
  ) {
    return false;
  }
  if (version === 1) return true;
  if (record.supersedes !== null && typeof record.supersedes !== "string") {
    return false;
  }
  if (version === 2) return true;
  return Array.isArray(record.coAuthors) && record.coAuthors.every(isCoAuthorShape);
}

/**
 * Parse v1, v2, and v3 envelopes; every unknown, invalid, or legacy value stays
 * plain text.
 */
export function parseProposalDescription(raw: string): ParsedProposalDescription {
  const version: EnvelopeVersion | null = raw.startsWith(PROPOSAL_METADATA_PREFIX)
    ? 1
    : raw.startsWith(PROPOSAL_METADATA_V2_PREFIX)
      ? 2
      : raw.startsWith(PROPOSAL_METADATA_V3_PREFIX)
        ? 3
        : null;

  if (version === null) {
    return { kind: "legacy", metadata: null, raw };
  }
  if (new TextEncoder().encode(raw).byteLength > PROPOSAL_METADATA_LIMITS.envelopeBytes) {
    return { kind: "legacy", metadata: null, raw };
  }

  const prefix =
    version === 1
      ? PROPOSAL_METADATA_PREFIX
      : version === 2
        ? PROPOSAL_METADATA_V2_PREFIX
        : PROPOSAL_METADATA_V3_PREFIX;

  try {
    const candidate: unknown = JSON.parse(raw.slice(prefix.length));
    if (!isExactEnvelopeShape(candidate, version)) {
      return { kind: "legacy", metadata: null, raw };
    }
    const errors = validateProposalMetadataDraft(candidate);
    if (hasProposalMetadataErrors(errors)) {
      return { kind: "legacy", metadata: null, raw };
    }
    const metadata = normalizeProposalMetadataDraft(candidate);

    if (version === 2 && supersedesOf(metadata) === null) {
      return { kind: "legacy", metadata: null, raw };
    }
    if (version === 3 && coAuthorsOf(metadata).length === 0) {
      return { kind: "legacy", metadata: null, raw };
    }

    return { kind: "versioned", metadata, raw };
  } catch {
    return { kind: "legacy", metadata: null, raw };
  }
}

export function proposalTitle(raw: string): string | null {
  const parsed = parseProposalDescription(raw);
  return parsed.kind === "versioned" ? parsed.metadata.title : null;
}

export function proposalSummary(raw: string): string {
  const parsed = parseProposalDescription(raw);
  return parsed.kind === "versioned" ? parsed.metadata.summary : raw.trim();
}
