import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseProposalIndexSnapshot } from "@/lib/proposal-index/store";
import type { ProposalIndexSnapshot } from "@/lib/proposal-index/types";
import { parseEncryptionKey } from "./crypto";
import { loadFileWebhookStore, type DiscordWebhookStore } from "./store";

let memoryStore: DiscordWebhookStore | null = null;

export function encryptionKeyFromEnv(): Buffer | null {
  return parseEncryptionKey(process.env.DISCORD_WEBHOOK_ENCRYPTION_KEY);
}

export function appBaseUrlFromEnv(): string {
  return (
    process.env.DISCORD_APP_BASE_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

export function dispatchSecretFromEnv(): string | null {
  const secret = process.env.DISCORD_DISPATCH_SECRET?.trim();
  return secret ? secret : null;
}

export async function getWebhookStore(): Promise<DiscordWebhookStore> {
  if (memoryStore) return memoryStore;
  return loadFileWebhookStore();
}

/** Test-only in-memory store so API tests do not write disk. */
export function setWebhookStoreForTests(store: DiscordWebhookStore | null): void {
  memoryStore = store;
}

export async function loadDispatchIndex(): Promise<ProposalIndexSnapshot> {
  const filePath =
    process.env.DISCORD_PROPOSAL_INDEX_PATH ??
    path.join(process.cwd(), "public", "proposal-index.json");
  const raw = await readFile(filePath, "utf8");
  const snapshot = parseProposalIndexSnapshot(JSON.parse(raw) as unknown);
  if (!snapshot) {
    throw new Error("Proposal index payload is not a version 1 snapshot.");
  }
  return snapshot;
}

export function jsonContainsWebhookSecret(body: unknown, webhookUrl: string): boolean {
  return JSON.stringify(body).includes(webhookUrl);
}
