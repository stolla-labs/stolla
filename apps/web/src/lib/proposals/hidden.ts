import { canEditCommunitySettings } from "@/lib/community/settings";

export type HiddenProposalRecord = {
  proposalId: string;
  hiddenBy: string;
  hiddenAt: string;
  reason: string | null;
};

function storageKey(governorContractId: string): string {
  return `stolla:hidden-proposals:v1:${governorContractId}`;
}

export function canModerateProposalVisibility(
  viewerAddress: string | null | undefined,
  communityOwner: string | null | undefined,
): boolean {
  return canEditCommunitySettings(viewerAddress, communityOwner);
}

export function readHiddenProposals(
  governorContractId: string,
): Record<string, HiddenProposalRecord> {
  if (typeof window === "undefined" || !governorContractId) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(governorContractId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, HiddenProposalRecord> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Partial<HiddenProposalRecord>;
      if (
        typeof entry.proposalId === "string" &&
        typeof entry.hiddenBy === "string" &&
        typeof entry.hiddenAt === "string"
      ) {
        result[id] = {
          proposalId: entry.proposalId,
          hiddenBy: entry.hiddenBy,
          hiddenAt: entry.hiddenAt,
          reason: typeof entry.reason === "string" ? entry.reason : null,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function getHiddenProposalRecord(
  governorContractId: string,
  proposalId: string,
): HiddenProposalRecord | null {
  return readHiddenProposals(governorContractId)[proposalId] ?? null;
}

function writeHiddenProposals(
  governorContractId: string,
  records: Record<string, HiddenProposalRecord>,
): void {
  if (typeof window === "undefined" || !governorContractId) return;
  if (Object.keys(records).length === 0) {
    window.localStorage.removeItem(storageKey(governorContractId));
    return;
  }
  window.localStorage.setItem(
    storageKey(governorContractId),
    JSON.stringify(records),
  );
}

export function hideProposal(
  governorContractId: string,
  input: {
    proposalId: string;
    actorAddress: string | null | undefined;
    communityOwner: string | null | undefined;
    reason?: string | null;
    nowIso?: string;
  },
): Record<string, HiddenProposalRecord> {
  if (
    !canModerateProposalVisibility(input.actorAddress, input.communityOwner) ||
    !input.actorAddress
  ) {
    throw new Error("Only the community owner can hide proposals from UI lists.");
  }
  const existing = readHiddenProposals(governorContractId);
  const next: Record<string, HiddenProposalRecord> = {
    ...existing,
    [input.proposalId]: {
      proposalId: input.proposalId,
      hiddenBy: input.actorAddress.trim(),
      hiddenAt: input.nowIso ?? new Date().toISOString(),
      reason: input.reason?.trim() || null,
    },
  };
  writeHiddenProposals(governorContractId, next);
  return next;
}

export function unhideProposal(
  governorContractId: string,
  input: {
    proposalId: string;
    actorAddress: string | null | undefined;
    communityOwner: string | null | undefined;
  },
): Record<string, HiddenProposalRecord> {
  if (!canModerateProposalVisibility(input.actorAddress, input.communityOwner)) {
    throw new Error("Only the community owner can restore hidden proposals.");
  }
  const existing = readHiddenProposals(governorContractId);
  if (!(input.proposalId in existing)) return existing;
  const next = { ...existing };
  delete next[input.proposalId];
  writeHiddenProposals(governorContractId, next);
  return next;
}

/**
 * Excludes hidden proposals from default list views and Explore snippets unless
 * `showHidden` is enabled.
 */
export function filterVisibleProposals<T extends { id: string }>(
  proposals: readonly T[],
  hiddenMap: Record<string, HiddenProposalRecord>,
  showHidden = false,
): T[] {
  if (showHidden) return [...proposals];
  return proposals.filter((proposal) => !(proposal.id in hiddenMap));
}
