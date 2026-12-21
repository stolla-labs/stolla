/**
 * Browser loader for creator analytics. Caps roster and event scans for v1;
 * see docs/creator-membership-analytics.md.
 */

import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { createReadOnlyGovernorClientFor } from "@/lib/contracts";
import { fetchMemberRoster, type NftRosterClient } from "@/lib/community/roster";
import {
  emptyCreatorAnalyticsInput,
  type AnalyticsProposal,
  type AnalyticsVote,
  type CreatorAnalyticsInput,
  type MembershipEvent,
} from "@/lib/community/creator-analytics";
import { getE2EBridge } from "@/lib/e2eMock";
import { decodeProposalEvent, fetchGovernorEvents } from "@/lib/proposal-events";
import { resolveEventStartLedger } from "@/lib/proposal-events/retention";
import { config, requireGovernorStartLedger } from "@/lib/stellar";

export const ANALYTICS_MAX_EVENT_PAGES = 20;
export const ANALYTICS_MAX_PROPOSALS = 50;

export type CreatorAnalyticsLoadOptions = {
  nftContractId: string;
  governorContractId: string;
  createdAtLedger: number;
  rosterClient?: NftRosterClient;
  now?: () => Date;
};

const ZERO_ACCOUNT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function topicName(value: unknown): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const scVal = value as {
    switch?: () => { name?: string };
    sym?: () => { toString(): string };
    str?: () => { toString(): string };
  };
  try {
    const kind = scVal.switch?.().name;
    if (kind === "scvSymbol") return scVal.sym?.().toString() ?? "";
    if (kind === "scvString") return scVal.str?.().toString() ?? "";
  } catch {
    return "";
  }
  try {
    const native = scValToNative(value as never);
    return typeof native === "string" ? native : "";
  } catch {
    return "";
  }
}

function nativeAddress(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  try {
    const native = scValToNative(value as never);
    if (typeof native === "string" && native.length > 0) return native;
    if (native && typeof native === "object" && "toString" in native) {
      const text = String(native);
      if (text && text !== "[object Object]") return text;
    }
  } catch {
    return null;
  }
  return null;
}

function nativeTokenId(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "bigint") return Number(value);
  try {
    const native = scValToNative(value as never);
    if (typeof native === "number") return native;
    if (typeof native === "bigint") return Number(native);
    if (Array.isArray(native) && native.length > 0) {
      const first = native[0];
      return typeof first === "bigint" ? Number(first) : Number(first);
    }
  } catch {
    return null;
  }
  return null;
}

export function decodeMembershipEvent(event: {
  ledger: number;
  topic: unknown[];
  value: unknown;
}): MembershipEvent | null {
  if (!event.topic || event.topic.length < 1) return null;
  const kind = topicName(event.topic[0]);
  if (kind !== "transfer" && kind !== "mint") return null;

  const tokenId = nativeTokenId(event.value);
  if (tokenId === null || !Number.isSafeInteger(tokenId) || tokenId < 0) return null;

  if (kind === "mint") {
    const to = event.topic.length >= 2 ? nativeAddress(event.topic[1]) : null;
    return { ledger: event.ledger, tokenId, from: null, to };
  }

  const from = event.topic.length >= 2 ? nativeAddress(event.topic[1]) : null;
  const to =
    event.topic.length >= 3
      ? nativeAddress(event.topic[2])
      : nativeAddress(event.topic[1]);
  const minted = !from || from === ZERO_ACCOUNT;
  return {
    ledger: event.ledger,
    tokenId,
    from: minted ? null : from,
    to,
  };
}

async function scanContractEvents(
  contractId: string,
  startLedger: number,
): Promise<{
  events: rpc.Api.EventResponse[];
  latestLedger: number;
  incomplete: boolean;
  retentionClamped: boolean;
}> {
  const server = new rpc.Server(config.rpcUrl, {
    allowHttp: config.rpcUrl.startsWith("http://"),
  });
  const latest = await server.getLatestLedger();
  const resolved = await resolveEventStartLedger(server, startLedger);
  const events: rpc.Api.EventResponse[] = [];
  const seen = new Set<string>();
  let incomplete = false;

  try {
    for await (const page of fetchGovernorEvents({
      server,
      contractId,
      startLedger: resolved.startLedger,
      maxPages: ANALYTICS_MAX_EVENT_PAGES,
    })) {
      if (page.events.length === 0) break;
      for (const event of page.events) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        events.push(event);
      }
      if (page.events.length < 1) break;
    }
  } catch {
    incomplete = true;
  }

  return {
    events,
    latestLedger: latest.sequence,
    incomplete,
    retentionClamped: resolved.clamped,
  };
}

export async function loadCreatorAnalyticsInput(
  options: CreatorAnalyticsLoadOptions,
): Promise<CreatorAnalyticsInput> {
  const computedAt = (options.now ?? (() => new Date()))().toISOString();
  const extraCaveats: string[] = [];

  if (getE2EBridge()?.proposals?.[options.governorContractId]) {
    return emptyCreatorAnalyticsInput(0, computedAt, [
      "End-to-end mocks skip live membership and vote history.",
    ]);
  }

  let latestLedger = 0;
  try {
    const server = new rpc.Server(config.rpcUrl, {
      allowHttp: config.rpcUrl.startsWith("http://"),
    });
    latestLedger = (await server.getLatestLedger()).sequence;
  } catch {
    extraCaveats.push("The latest ledger could not be read, so freshness is unknown.");
  }

  const roster = await fetchMemberRoster({
    nftContractId: options.nftContractId,
    client: options.rosterClient,
  }).catch(() => {
    extraCaveats.push("The membership roster could not be loaded.");
    return { members: [], totalSupply: 0, hasMore: false };
  });

  const membershipEvents: MembershipEvent[] = [];
  let historyPartial = false;

  try {
    const nftScan = await scanContractEvents(
      options.nftContractId,
      Math.max(1, options.createdAtLedger),
    );
    latestLedger = Math.max(latestLedger, nftScan.latestLedger);
    historyPartial ||= nftScan.incomplete || nftScan.retentionClamped;
    if (nftScan.retentionClamped) {
      extraCaveats.push(
        "NFT history starts after the community create ledger because earlier events left the RPC retention window.",
      );
    }
    if (nftScan.events.length >= ANALYTICS_MAX_EVENT_PAGES * 100) {
      extraCaveats.push("NFT event scan stopped at the v1 page cap.");
      historyPartial = true;
    }
    for (const event of nftScan.events) {
      const decoded = decodeMembershipEvent(event);
      if (decoded) membershipEvents.push(decoded);
    }
  } catch {
    historyPartial = true;
    extraCaveats.push("NFT mint and transfer history could not be loaded.");
  }

  const votes: AnalyticsVote[] = [];
  const created: Array<{
    id: string;
    createdLedger: number;
    voteSnapshot: number;
    voteEnd: number;
  }> = [];

  try {
    const startLedger = requireGovernorStartLedger();
    const govScan = await scanContractEvents(options.governorContractId, startLedger);
    latestLedger = Math.max(latestLedger, govScan.latestLedger);
    historyPartial ||= govScan.incomplete || govScan.retentionClamped;
    if (govScan.retentionClamped) {
      extraCaveats.push(
        "Governor history starts inside the RPC retention window; earlier proposals or votes may be missing.",
      );
    }
    for (const event of govScan.events) {
      const decoded = decodeProposalEvent(event, {
        expectedContractId: options.governorContractId,
      });
      if (!decoded.ok) {
        if (
          decoded.reason !== "unknown-event-type" &&
          decoded.reason !== "not-a-contract-event"
        ) {
          historyPartial = true;
        }
        continue;
      }
      if (decoded.event.kind === "proposal_created") {
        created.push({
          id: decoded.event.proposalId,
          createdLedger: event.ledger,
          voteSnapshot: decoded.event.voteSnapshot,
          voteEnd: decoded.event.voteEnd,
        });
      } else if (decoded.event.kind === "vote_cast") {
        votes.push({
          proposalId: decoded.event.proposalId,
          voter: decoded.event.voter,
          ledger: event.ledger,
        });
      }
    }
  } catch (error) {
    historyPartial = true;
    extraCaveats.push(
      error instanceof Error
        ? error.message
        : "Governor proposal and vote history could not be loaded.",
    );
  }

  const limited = created.slice(0, ANALYTICS_MAX_PROPOSALS);
  if (created.length > ANALYTICS_MAX_PROPOSALS) {
    historyPartial = true;
    extraCaveats.push(
      `Proposal state reads are capped at ${ANALYTICS_MAX_PROPOSALS} for this v1 panel.`,
    );
  }

  const proposals: AnalyticsProposal[] = [];
  if (limited.length > 0) {
    try {
      const reader = createReadOnlyGovernorClientFor(options.governorContractId);
      const states = await Promise.all(
        limited.map(async (proposal) => {
          try {
            const tx = await reader.proposal_state({
              proposal_id: Buffer.from(proposal.id, "hex"),
            });
            return { ...proposal, state: Number(tx.result) };
          } catch {
            historyPartial = true;
            return { ...proposal, state: -1 };
          }
        }),
      );
      proposals.push(...states);
    } catch {
      historyPartial = true;
      extraCaveats.push("Proposal states could not be read from the Governor.");
      for (const proposal of limited) {
        proposals.push({ ...proposal, state: -1 });
      }
    }
  }

  return {
    latestLedger: latestLedger || options.createdAtLedger,
    rosterAddresses: roster.members.map((member) => member.address),
    rosterHasMore: roster.hasMore,
    totalSupply: roster.totalSupply,
    membershipEvents,
    votes,
    proposals,
    historyPartial,
    extraCaveats,
    computedAt,
  };
}
