import {
  PROPOSAL_METADATA_LIMITS,
  PROPOSAL_METADATA_PREFIX,
  PROPOSAL_METADATA_V2_PREFIX,
  PROPOSAL_METADATA_V3_PREFIX,
} from "./constants";
import type { ProposalMetadataDraft } from "./types";
import {
  hasProposalMetadataErrors,
  normalizeProposalMetadataDraft,
  validateProposalMetadataDraft,
} from "./validation";

/**
 * Serialize using a fixed key order so identical Unicode input is
 * deterministic.
 */
export function serializeProposalMetadata(draft: ProposalMetadataDraft): string {
  const errors = validateProposalMetadataDraft(draft);
  if (hasProposalMetadataErrors(errors)) {
    throw new Error(Object.values(errors)[0] ?? "Proposal metadata is invalid.");
  }

  const metadata = normalizeProposalMetadataDraft(draft);
  const envelope =
    metadata.version === 3
      ? `${PROPOSAL_METADATA_V3_PREFIX}${JSON.stringify({
          version: 3,
          title: metadata.title,
          summary: metadata.summary,
          body: metadata.body,
          discussionUrl: metadata.discussionUrl,
          supersedes: metadata.supersedes,
          coAuthors: metadata.coAuthors,
        })}`
      : metadata.version === 2
        ? `${PROPOSAL_METADATA_V2_PREFIX}${JSON.stringify({
            version: 2,
            title: metadata.title,
            summary: metadata.summary,
            body: metadata.body,
            discussionUrl: metadata.discussionUrl,
            supersedes: metadata.supersedes,
          })}`
        : `${PROPOSAL_METADATA_PREFIX}${JSON.stringify({
            version: 1,
            title: metadata.title,
            summary: metadata.summary,
            body: metadata.body,
            discussionUrl: metadata.discussionUrl,
          })}`;

  if (new TextEncoder().encode(envelope).byteLength > PROPOSAL_METADATA_LIMITS.envelopeBytes) {
    throw new Error(
      `Serialized proposal metadata exceeds ${PROPOSAL_METADATA_LIMITS.envelopeBytes} bytes.`,
    );
  }
  return envelope;
}
