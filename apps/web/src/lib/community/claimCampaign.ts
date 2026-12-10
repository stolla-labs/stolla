import { StrKey } from "@stellar/stellar-sdk";
import { canEditCommunitySettings } from "./settings";

export type ClaimCampaignMode = "allowlist" | "open";
export type ClaimCampaignStatus = "open" | "paused" | "closed";

/**
 * Auth & enforcement model:
 * Owners configure claim policies (mode, allowlist addresses, supply cap, open/paused/closed)
 * stored per community. The claim UI enforces these rules pre-transaction and records completed
 * claims per wallet; on-chain mint still respects the NFT contract's authorized minter module.
 */
export type CommunityClaimCampaign = {
  communityId: string;
  mode: ClaimCampaignMode;
  status: ClaimCampaignStatus;
  supplyCap: number;
  allowlist: string[];
  claimedWallets: string[];
  updatedAt: string;
};

export type ClaimEligibilityResult =
  | { status: "not-configured"; reason: string }
  | { status: "paused"; reason: string }
  | { status: "closed"; reason: string }
  | { status: "disconnected"; reason: string; remainingSupply: number }
  | { status: "exhausted"; reason: string }
  | { status: "already-claimed"; reason: string; remainingSupply: number }
  | { status: "not-allowlisted"; reason: string; remainingSupply: number }
  | { status: "eligible"; remainingSupply: number };

function storageKey(communityId: string): string {
  return `stolla:claim-campaign:v1:${communityId}`;
}

export function parseAllowlistInput(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: [], invalid: [] };

  let candidates: string[] = [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        candidates = parsed.map((item) => String(item).trim());
      }
    } catch {
      return { valid: [], invalid: ["Malformed JSON array."] };
    }
  } else {
    candidates = trimmed
      .split(/[\n,;]+/)
      .map((cell) => cell.trim())
      .filter(Boolean);
  }

  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const addr of candidates) {
    if (!StrKey.isValidEd25519PublicKey(addr)) {
      invalid.push(addr);
      continue;
    }
    if (!seen.has(addr)) {
      seen.add(addr);
      valid.push(addr);
    }
  }
  return { valid, invalid };
}

export function readClaimCampaign(communityId: string): CommunityClaimCampaign | null {
  if (typeof window === "undefined" || !communityId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(communityId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CommunityClaimCampaign>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.communityId !== "string") {
      return null;
    }
    return {
      communityId: parsed.communityId,
      mode: parsed.mode === "open" ? "open" : "allowlist",
      status:
        parsed.status === "paused" || parsed.status === "closed"
          ? parsed.status
          : "open",
      supplyCap:
        typeof parsed.supplyCap === "number" && parsed.supplyCap > 0
          ? Math.floor(parsed.supplyCap)
          : 100,
      allowlist: Array.isArray(parsed.allowlist) ? parsed.allowlist : [],
      claimedWallets: Array.isArray(parsed.claimedWallets) ? parsed.claimedWallets : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

export function saveClaimCampaign(
  communityId: string,
  input: {
    actorAddress: string | null | undefined;
    communityOwner: string | null | undefined;
    mode: ClaimCampaignMode;
    status: ClaimCampaignStatus;
    supplyCap: number;
    allowlist: string[];
  },
): CommunityClaimCampaign {
  if (!canEditCommunitySettings(input.actorAddress, input.communityOwner)) {
    throw new Error("Only the community owner can configure claim campaigns.");
  }
  if (!Number.isInteger(input.supplyCap) || input.supplyCap <= 0) {
    throw new Error("Supply cap must be a positive whole number.");
  }
  if (input.mode === "allowlist" && input.allowlist.length === 0) {
    throw new Error("Allowlist mode requires at least one valid Stellar address.");
  }
  const existing = readClaimCampaign(communityId);
  const next: CommunityClaimCampaign = {
    communityId,
    mode: input.mode,
    status: input.status,
    supplyCap: input.supplyCap,
    allowlist: input.allowlist,
    claimedWallets: existing?.claimedWallets ?? [],
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(communityId), JSON.stringify(next));
  }
  return next;
}

export function recordClaimForWallet(
  communityId: string,
  walletAddress: string,
): CommunityClaimCampaign | null {
  const existing = readClaimCampaign(communityId);
  if (!existing) return null;
  if (existing.claimedWallets.includes(walletAddress)) return existing;
  const next: CommunityClaimCampaign = {
    ...existing,
    claimedWallets: [...existing.claimedWallets, walletAddress],
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(communityId), JSON.stringify(next));
  }
  return next;
}

export function evaluateClaimEligibility({
  campaign,
  walletAddress,
  currentBalance = 0,
}: {
  campaign: CommunityClaimCampaign | null;
  walletAddress: string | null | undefined;
  currentBalance?: number;
}): ClaimEligibilityResult {
  if (!campaign) {
    return {
      status: "not-configured",
      reason: "This community has not opened a self-claim campaign yet.",
    };
  }
  if (campaign.status === "paused") {
    return {
      status: "paused",
      reason: "This claim campaign is temporarily paused by the community owner.",
    };
  }
  if (campaign.status === "closed") {
    return {
      status: "closed",
      reason: "This claim campaign has been closed.",
    };
  }

  const remainingSupply = Math.max(
    0,
    campaign.supplyCap - campaign.claimedWallets.length,
  );
  if (remainingSupply <= 0) {
    return {
      status: "exhausted",
      reason: "All membership passes in this claim campaign have already been minted.",
    };
  }

  const wallet = walletAddress?.trim();
  if (!wallet) {
    return {
      status: "disconnected",
      reason: "Connect your wallet to check eligibility and claim your membership NFT.",
      remainingSupply,
    };
  }

  if (campaign.claimedWallets.includes(wallet) || currentBalance > 0) {
    return {
      status: "already-claimed",
      reason: "This wallet has already claimed a membership NFT in this campaign.",
      remainingSupply,
    };
  }

  if (campaign.mode === "allowlist" && !campaign.allowlist.includes(wallet)) {
    return {
      status: "not-allowlisted",
      reason:
        "This wallet is not included in the community's published allowlist for this campaign.",
      remainingSupply,
    };
  }

  return { status: "eligible", remainingSupply };
}
