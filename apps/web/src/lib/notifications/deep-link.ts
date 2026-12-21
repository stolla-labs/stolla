/**
 * Canonical community proposal detail URL used in reminder messages.
 * Matches the share URL on the proposal detail page (#303).
 */

export function buildProposalDetailPath(
  communityId: string,
  proposalId: string,
): string {
  return `/communities/${encodeURIComponent(communityId)}/proposals/${encodeURIComponent(proposalId)}`;
}

export function buildProposalDetailUrl(
  origin: string,
  communityId: string,
  proposalId: string,
): string {
  return `${origin.replace(/\/$/, "")}${buildProposalDetailPath(communityId, proposalId)}`;
}
