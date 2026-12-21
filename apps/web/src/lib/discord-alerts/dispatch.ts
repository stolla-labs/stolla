import { STELLAR_LEDGER_CLOSE_SECONDS } from "@/lib/community/governanceDisplay";
import type { IndexedProposalEvent, IndexedProposalRecord, ProposalIndexSnapshot } from "@/lib/proposal-index/types";
import { decryptWebhookUrl } from "./crypto";
import { postDiscordWebhook } from "./discord-client";
import { buildAlertPayload } from "./payload";
import { deliveryKey, type DiscordWebhookStore } from "./store";
import {
  REMINDER_1H_MS,
  REMINDER_24H_MS,
  type DiscordAlertEvent,
  type DiscordCommunityRef,
} from "./types";

export type DispatchResult = {
  attempted: number;
  delivered: number;
  skipped: number;
  failed: number;
};

function latestEvent(
  record: IndexedProposalRecord,
  name: IndexedProposalEvent["name"],
): IndexedProposalEvent | undefined {
  return [...record.events].reverse().find((event) => event.name === name);
}

function voteEndLedger(record: IndexedProposalRecord): number | null {
  const created = latestEvent(record, "ProposalCreated");
  if (typeof created?.voteEnd === "number") return created.voteEnd;
  for (const event of record.events) {
    if (typeof event.voteEnd === "number") return event.voteEnd;
  }
  return null;
}

function isTerminal(record: IndexedProposalRecord): boolean {
  return record.events.some(
    (event) =>
      event.name === "ProposalExecuted" || event.name === "ProposalCancelled",
  );
}

function remainingMs(voteEnd: number, currentLedger: number): number {
  return (voteEnd - currentLedger) * STELLAR_LEDGER_CLOSE_SECONDS * 1000;
}

function lifecycleEventFor(
  name: IndexedProposalEvent["name"],
): DiscordAlertEvent | null {
  if (name === "ProposalCreated") return "proposalCreated";
  if (name === "ProposalQueued") return "proposalQueued";
  if (name === "ProposalExecuted") return "proposalExecuted";
  if (name === "ProposalCancelled") return "proposalCancelled";
  return null;
}

export async function dispatchProposalAlerts(options: {
  store: DiscordWebhookStore;
  snapshot: ProposalIndexSnapshot;
  communities: DiscordCommunityRef[];
  encryptionKey: Buffer;
  appBaseUrl: string;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<DispatchResult> {
  const result: DispatchResult = { attempted: 0, delivered: 0, skipped: 0, failed: 0 };
  const currentLedger = options.snapshot.indexedThroughLedger;

  for (const communityId of options.store.listCommunityIds()) {
    const stored = options.store.get(communityId);
    const community = options.communities.find((row) => row.id === communityId);
    if (!stored || !community) {
      result.skipped += 1;
      continue;
    }

    let webhookUrl: string;
    try {
      webhookUrl = decryptWebhookUrl(stored, options.encryptionKey);
    } catch {
      result.failed += 1;
      continue;
    }

    const records = options.snapshot.records.filter(
      (record) => record.governorContractId === community.governorContract,
    );

    for (const record of records) {
      const created = latestEvent(record, "ProposalCreated");
      const title = created?.description;

      const pending: DiscordAlertEvent[] = [];

      if (
        stored.events.proposalCreated &&
        created &&
        created.ledger > stored.alertFromLedger
      ) {
        pending.push("proposalCreated");
      }

      for (const event of record.events) {
        const mapped = lifecycleEventFor(event.name);
        if (!mapped || mapped === "proposalCreated") continue;
        if (!stored.events[mapped]) continue;
        if (event.ledger <= stored.alertFromLedger) continue;
        pending.push(mapped);
      }

      const voteEnd = voteEndLedger(record);
      if (
        currentLedger !== null &&
        voteEnd !== null &&
        !isTerminal(record) &&
        currentLedger < voteEnd
      ) {
        const remaining = remainingMs(voteEnd, currentLedger);
        if (stored.events.voteEnding24h && remaining > 0 && remaining <= REMINDER_24H_MS) {
          pending.push("voteEnding24h");
        }
        if (stored.events.voteEnding1h && remaining > 0 && remaining <= REMINDER_1H_MS) {
          pending.push("voteEnding1h");
        }
      }

      const uniquePending = [...new Set(pending)];
      for (const event of uniquePending) {
        const key = deliveryKey(
          community.id,
          record.governorContractId,
          record.proposalId,
          event,
        );
        if (options.store.hasDelivery(key)) {
          result.skipped += 1;
          continue;
        }

        result.attempted += 1;
        const posted = await postDiscordWebhook({
          webhookUrl,
          payload: buildAlertPayload({
            event,
            title,
            proposalId: record.proposalId,
            communityId: community.id,
            communityName: community.name,
            appBaseUrl: options.appBaseUrl,
          }),
          fetchImpl: options.fetchImpl,
        });

        if (posted.ok) {
          await options.store.markDelivery(key, (options.now ?? new Date()).toISOString());
          result.delivered += 1;
        } else {
          result.failed += 1;
        }
      }
    }
  }

  return result;
}
