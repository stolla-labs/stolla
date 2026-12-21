import { StrKey, contract, rpc } from "@stellar/stellar-sdk";
import type { AssembledTransaction, MethodOptions, SignTransaction } from "@stellar/stellar-sdk/contract";
import { ipfsGatewayList } from "./ipfsGateways";
import { config, requireRpcConfig } from "../stellar";

export type ClaimCampaign = {
  id: number;
  root: Uint8Array | null;
  allowlist_uri: string;
  token_uri: string;
  cap: number;
  claimed: number;
  active: boolean;
  ends_at_ledger: number;
};

export type ClaimClient = contract.Client & {
  get_claim_campaign: (options?: MethodOptions) => Promise<AssembledTransaction<ClaimCampaign | null>>;
  has_claimed: (args: { account: string }, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>;
  claim: (args: { account: string; proof: Uint8Array[] }, options?: MethodOptions) => Promise<AssembledTransaction<number>>;
  configure_claim: (args: { root: Uint8Array | null; allowlist_uri: string; token_uri: string; cap: number }, options?: MethodOptions) => Promise<AssembledTransaction<number>>;
  set_claim_active: (args: { active: boolean }, options?: MethodOptions) => Promise<AssembledTransaction<null>>;
};

/** Reads the deployed spec, so older NFT deployments fail closed without a claim method. */
export async function createClaimClient(contractId: string, wallet?: { publicKey: string; signTransaction: SignTransaction }): Promise<ClaimClient> {
  const rpc = requireRpcConfig();
  return await contract.Client.from({
    contractId,
    rpcUrl: rpc.rpcUrl,
    networkPassphrase: rpc.networkPassphrase,
    ...wallet,
  }) as ClaimClient;
}

export async function getClaimLedger(): Promise<number> {
  return (await new rpc.Server(config.rpcUrl).getLatestLedger()).sequence;
}

const encoder = new TextEncoder();
// Canonical JSON stays below the pin route's 256 KB document limit.
const MAX_ADDRESSES = 4_000;

export function parseAllowlist(raw: string): string[] {
  let entries: unknown;
  try {
    entries = JSON.parse(raw);
  } catch {
    const rows = raw.trim().split(/\r?\n/);
    if (rows[0]?.trim().toLowerCase() === "address") rows.shift();
    entries = rows.map((row) => row.trim().replace(/^"|"$/g, ""));
  }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_ADDRESSES) {
    throw new Error(`Provide 1 to ${MAX_ADDRESSES} wallet addresses in a CSV or JSON array.`);
  }
  const addresses = entries.map((entry) => typeof entry === "string" ? entry.trim() : null);
  if (addresses.some((address) => !address || !StrKey.isValidEd25519PublicKey(address))) {
    throw new Error("The allowlist contains an invalid Stellar G address.");
  }
  const unique = new Set(addresses as string[]);
  if (unique.size !== addresses.length) throw new Error("The allowlist contains a duplicate address.");
  return [...unique].sort();
}

function compare(a: Uint8Array, b: Uint8Array): number {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

async function parent(a: Uint8Array, b: Uint8Array): Promise<Uint8Array> {
  const ordered = compare(a, b) <= 0 ? [a, b] : [b, a];
  const bytes = new Uint8Array(64);
  bytes.set(ordered[0]);
  bytes.set(ordered[1], 32);
  return sha256(bytes);
}

/** Leaves are SHA256 of the exact Stellar G address text; odd nodes repeat. */
export async function buildAllowlist(addresses: string[], member?: string): Promise<{ root: Uint8Array; proof: Uint8Array[] | null }> {
  if (addresses.length === 0) throw new Error("The allowlist is empty.");
  let index = member ? addresses.indexOf(member) : -1;
  let level = await Promise.all(addresses.map((address) => sha256(encoder.encode(address))));
  const proof: Uint8Array[] = [];
  while (level.length > 1) {
    if (index >= 0) proof.push(level[index ^ 1] ?? level[index]);
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(await parent(level[i], level[i + 1] ?? level[i]));
    }
    level = next;
    if (index >= 0) index = Math.floor(index / 2);
  }
  return { root: level[0], proof: index < 0 ? null : proof };
}

export function sameRoot(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === 32 && b.length === 32 && a.every((byte, i) => byte === b[i]);
}

/** Only fetch a pinned CID, then verify its addresses against the on-chain root. */
export async function loadAllowlist(uri: string): Promise<string[]> {
  if (!/^ipfs:\/\/[a-zA-Z0-9]+$/.test(uri)) throw new Error("Campaign allowlist URI is invalid.");
  const cid = uri.slice(7);
  for (const gateway of ipfsGatewayList()) {
    try {
      const response = await fetch(`${gateway}${cid}`);
      if (!response.ok || Number(response.headers.get("content-length") ?? 0) > 500_000) continue;
      const raw = await response.text();
      if (raw.length > 500_000) continue;
      return parseAllowlist(raw);
    } catch { /* Try the next gateway. */ }
  }
  throw new Error("The campaign allowlist could not be loaded. Try again later.");
}

export function claimDenial(campaign: ClaimCampaign | null, alreadyClaimed: boolean, eligible: boolean, currentLedger?: number): string | null {
  if (!campaign) return "No claim campaign is available yet.";
  if (!campaign.active || (currentLedger !== undefined && currentLedger >= campaign.ends_at_ledger)) return "This claim campaign is closed.";
  if (alreadyClaimed) return "This wallet has already claimed in this campaign.";
  if (campaign.claimed >= campaign.cap) return "All membership claims have been taken.";
  if (!eligible) return "This wallet is not on the campaign allowlist.";
  return null;
}
