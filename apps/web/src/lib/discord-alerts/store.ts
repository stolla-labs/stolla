import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_DISCORD_EVENT_TOGGLES,
  type DiscordEventToggles,
  type StoredDiscordWebhook,
} from "./types";
import { parseEventToggles } from "./events";

export type DiscordWebhookStoreSnapshot = {
  version: 1;
  communities: Record<string, StoredDiscordWebhook>;
  deliveries: Record<string, string>;
};

export function emptyWebhookStore(): DiscordWebhookStoreSnapshot {
  return { version: 1, communities: {}, deliveries: {} };
}

function parseStoredWebhook(value: unknown): StoredDiscordWebhook | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<StoredDiscordWebhook>;
  if (
    typeof row.ciphertext !== "string" ||
    typeof row.iv !== "string" ||
    typeof row.tag !== "string" ||
    typeof row.updatedAt !== "string"
  ) {
    return null;
  }
  const events = parseEventToggles(row.events);
  if (!events) return null;
  const alertFromLedger =
    typeof row.alertFromLedger === "number" &&
    Number.isSafeInteger(row.alertFromLedger) &&
    row.alertFromLedger >= 0
      ? row.alertFromLedger
      : 0;
  return {
    ciphertext: row.ciphertext,
    iv: row.iv,
    tag: row.tag,
    events,
    alertFromLedger,
    updatedAt: row.updatedAt,
  };
}

export function parseWebhookStoreSnapshot(value: unknown): DiscordWebhookStoreSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Partial<DiscordWebhookStoreSnapshot>;
  if (body.version !== 1 || !body.communities || typeof body.communities !== "object") {
    return null;
  }
  const communities: Record<string, StoredDiscordWebhook> = {};
  for (const [id, row] of Object.entries(body.communities)) {
    const parsed = parseStoredWebhook(row);
    if (!parsed) return null;
    communities[id.toLowerCase()] = parsed;
  }
  const deliveries: Record<string, string> = {};
  if (body.deliveries && typeof body.deliveries === "object") {
    for (const [key, stamp] of Object.entries(body.deliveries)) {
      if (typeof stamp === "string") deliveries[key] = stamp;
    }
  }
  return { version: 1, communities, deliveries };
}

export function deliveryKey(
  communityId: string,
  governorContractId: string,
  proposalId: string,
  event: string,
): string {
  return `${communityId.toLowerCase()}:${governorContractId}:${proposalId.toLowerCase()}:${event}`;
}

export class DiscordWebhookStore {
  constructor(
    private snapshot: DiscordWebhookStoreSnapshot = emptyWebhookStore(),
    private readonly persist?: (snapshot: DiscordWebhookStoreSnapshot) => Promise<void>,
  ) {}

  static fromSnapshot(value: unknown, persist?: (snapshot: DiscordWebhookStoreSnapshot) => Promise<void>) {
    const snapshot = parseWebhookStoreSnapshot(value) ?? emptyWebhookStore();
    return new DiscordWebhookStore(snapshot, persist);
  }

  toSnapshot(): DiscordWebhookStoreSnapshot {
    return {
      version: 1,
      communities: { ...this.snapshot.communities },
      deliveries: { ...this.snapshot.deliveries },
    };
  }

  get(communityId: string): StoredDiscordWebhook | null {
    return this.snapshot.communities[communityId.toLowerCase()] ?? null;
  }

  listCommunityIds(): string[] {
    return Object.keys(this.snapshot.communities);
  }

  async save(
    communityId: string,
    record: StoredDiscordWebhook,
  ): Promise<void> {
    this.snapshot.communities[communityId.toLowerCase()] = record;
    await this.flush();
  }

  async remove(communityId: string): Promise<void> {
    delete this.snapshot.communities[communityId.toLowerCase()];
    await this.flush();
  }

  hasDelivery(key: string): boolean {
    return Boolean(this.snapshot.deliveries[key]);
  }

  async markDelivery(key: string, at = new Date().toISOString()): Promise<void> {
    this.snapshot.deliveries[key] = at;
    await this.flush();
  }

  private async flush(): Promise<void> {
    if (this.persist) await this.persist(this.toSnapshot());
  }
}

export function defaultWebhookStorePath(): string {
  return (
    process.env.DISCORD_WEBHOOK_STORE_PATH ??
    path.join(process.cwd(), ".local", "discord-webhooks.json")
  );
}

export async function loadFileWebhookStore(
  filePath = defaultWebhookStorePath(),
): Promise<DiscordWebhookStore> {
  let snapshot = emptyWebhookStore();
  try {
    const raw = await readFile(filePath, "utf8");
    snapshot = parseWebhookStoreSnapshot(JSON.parse(raw) as unknown) ?? emptyWebhookStore();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
  }

  return new DiscordWebhookStore(snapshot, async (next) => {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  });
}

export function publicStatusFromRecord(
  record: StoredDiscordWebhook | null,
): { configured: boolean; events: DiscordEventToggles } {
  if (!record) {
    return { configured: false, events: { ...DEFAULT_DISCORD_EVENT_TOGGLES } };
  }
  return { configured: true, events: { ...record.events } };
}
