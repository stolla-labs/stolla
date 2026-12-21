import type { QuietHours } from "./quiet-hours";
import { DEFAULT_QUIET_HOURS } from "./quiet-hours";

export type TelegramEventPrefs = {
  newProposal: boolean;
  ending24h: boolean;
  ending1h: boolean;
};

export type TelegramLink = {
  walletAddress: string;
  chatId: string;
  enabled: boolean;
  events: TelegramEventPrefs;
  quietHours: QuietHours;
  communityIds: string[];
  linkedAt: string;
};

export type TelegramLinkCode = {
  code: string;
  walletAddress: string;
  communityIds: string[];
  expiresAt: number;
};

export const DEFAULT_TELEGRAM_EVENTS: TelegramEventPrefs = {
  newProposal: true,
  ending24h: true,
  ending1h: true,
};

type Store = {
  linksByWallet: Map<string, TelegramLink>;
  walletByChat: Map<string, string>;
  codes: Map<string, TelegramLinkCode>;
  delivered: Set<string>;
};

function emptyStore(): Store {
  return {
    linksByWallet: new Map(),
    walletByChat: new Map(),
    codes: new Map(),
    delivered: new Set(),
  };
}

const store: Store = emptyStore();

export function resetTelegramStore(): void {
  store.linksByWallet.clear();
  store.walletByChat.clear();
  store.codes.clear();
  store.delivered.clear();
}

export function putLinkCode(entry: TelegramLinkCode): void {
  for (const [code, existing] of store.codes) {
    if (existing.walletAddress === entry.walletAddress) {
      store.codes.delete(code);
    }
  }
  store.codes.set(entry.code, entry);
}

export function takeLinkCode(code: string): TelegramLinkCode | undefined {
  const entry = store.codes.get(code);
  if (entry) store.codes.delete(code);
  return entry;
}

export function peekLinkCode(code: string): TelegramLinkCode | undefined {
  return store.codes.get(code);
}

export function getLinkByWallet(walletAddress: string): TelegramLink | undefined {
  return store.linksByWallet.get(walletAddress);
}

export function getWalletByChat(chatId: string): string | undefined {
  return store.walletByChat.get(chatId);
}

export function listLinks(): TelegramLink[] {
  return [...store.linksByWallet.values()];
}

export function saveLink(link: TelegramLink): void {
  const previous = store.linksByWallet.get(link.walletAddress);
  if (previous && previous.chatId !== link.chatId) {
    store.walletByChat.delete(previous.chatId);
  }
  const previousWallet = store.walletByChat.get(link.chatId);
  if (previousWallet && previousWallet !== link.walletAddress) {
    store.linksByWallet.delete(previousWallet);
  }
  store.linksByWallet.set(link.walletAddress, link);
  store.walletByChat.set(link.chatId, link.walletAddress);
}

export function deleteLinkByWallet(walletAddress: string): TelegramLink | undefined {
  const existing = store.linksByWallet.get(walletAddress);
  if (!existing) return undefined;
  store.linksByWallet.delete(walletAddress);
  store.walletByChat.delete(existing.chatId);
  return existing;
}

export function deleteLinkByChat(chatId: string): TelegramLink | undefined {
  const wallet = store.walletByChat.get(chatId);
  if (!wallet) return undefined;
  return deleteLinkByWallet(wallet);
}

export function deliveryKey(
  walletAddress: string,
  proposalId: string,
  kind: string,
): string {
  return `${walletAddress}:${proposalId}:${kind}`;
}

export function hasDelivered(key: string): boolean {
  return store.delivered.has(key);
}

export function markDelivered(key: string): void {
  store.delivered.add(key);
}

export function defaultLinkFields(): Pick<
  TelegramLink,
  "enabled" | "events" | "quietHours"
> {
  return {
    enabled: true,
    events: { ...DEFAULT_TELEGRAM_EVENTS },
    quietHours: { ...DEFAULT_QUIET_HOURS },
  };
}
