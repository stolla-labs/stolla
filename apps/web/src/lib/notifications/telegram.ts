import { randomBytes } from "crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { buildProposalDetailUrl } from "./deep-link";
import { isInQuietHours, parseQuietHours, type QuietHours } from "./quiet-hours";
import type { ChannelDelivery, GovernanceReminder, GovernanceReminderKind } from "./types";
import {
  defaultLinkFields,
  deleteLinkByChat,
  deleteLinkByWallet,
  deliveryKey,
  getLinkByWallet,
  getWalletByChat,
  hasDelivered,
  listLinks,
  markDelivered,
  putLinkCode,
  saveLink,
  takeLinkCode,
  type TelegramEventPrefs,
  type TelegramLink,
} from "./telegram-store";

export const LINK_CODE_TTL_MS = 15 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type TelegramSender = (chatId: string, text: string) => Promise<void>;

export type TelegramPublicStatus = {
  linked: boolean;
  enabled: boolean;
  events: TelegramEventPrefs;
  quietHours: QuietHours;
  communityIds: string[];
  botUsername: string | null;
};

export type CreateLinkResult = {
  code: string;
  expiresAt: string;
  botUsername: string | null;
  startUrl: string | null;
};

export type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string };
    text?: string;
  };
};

function nowMs(now?: Date): number {
  return (now ?? new Date()).getTime();
}

export function isWalletAddress(value: unknown): value is string {
  return typeof value === "string" && StrKey.isValidEd25519PublicKey(value);
}

export function normalizeCommunityIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...new Set(ids)];
}

function randomCode(): string {
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

export function telegramBotUsername(): string | null {
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim();
  return username ? username.replace(/^@/, "") : null;
}

export function telegramStartUrl(code: string): string | null {
  const username = telegramBotUsername();
  return username ? `https://t.me/${username}?start=${encodeURIComponent(code)}` : null;
}

export function createLinkCode(
  walletAddress: string,
  communityIds: string[] = [],
  now: Date = new Date(),
): CreateLinkResult {
  if (!isWalletAddress(walletAddress)) {
    throw new Error("A valid Stellar wallet address is required.");
  }
  const code = randomCode();
  const expiresAt = nowMs(now) + LINK_CODE_TTL_MS;
  putLinkCode({
    code,
    walletAddress,
    communityIds: normalizeCommunityIds(communityIds),
    expiresAt,
  });
  return {
    code,
    expiresAt: new Date(expiresAt).toISOString(),
    botUsername: telegramBotUsername(),
    startUrl: telegramStartUrl(code),
  };
}

export function consumeLinkCode(
  code: string,
  chatId: string,
  now: Date = new Date(),
): TelegramLink {
  const normalized = code.trim().toUpperCase();
  const pending = takeLinkCode(normalized);
  if (!pending) {
    throw new Error("That link code is unknown or already used.");
  }
  if (pending.expiresAt <= nowMs(now)) {
    throw new Error("That link code has expired. Generate a new one in Stolla.");
  }
  const defaults = defaultLinkFields();
  const existing = getLinkByWallet(pending.walletAddress);
  const link: TelegramLink = {
    walletAddress: pending.walletAddress,
    chatId: String(chatId),
    enabled: existing?.enabled ?? defaults.enabled,
    events: existing?.events ?? defaults.events,
    quietHours: existing?.quietHours ?? defaults.quietHours,
    communityIds:
      pending.communityIds.length > 0
        ? pending.communityIds
        : (existing?.communityIds ?? []),
    linkedAt: now.toISOString(),
  };
  saveLink(link);
  return link;
}

export function publicStatus(walletAddress: string): TelegramPublicStatus {
  const link = getLinkByWallet(walletAddress);
  const defaults = defaultLinkFields();
  return {
    linked: Boolean(link),
    enabled: link?.enabled ?? false,
    events: link?.events ?? defaults.events,
    quietHours: link?.quietHours ?? defaults.quietHours,
    communityIds: link?.communityIds ?? [],
    botUsername: telegramBotUsername(),
  };
}

export function parseEventPrefs(value: unknown): TelegramEventPrefs | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<TelegramEventPrefs>;
  if (
    typeof raw.newProposal !== "boolean" ||
    typeof raw.ending24h !== "boolean" ||
    typeof raw.ending1h !== "boolean"
  ) {
    return null;
  }
  return {
    newProposal: raw.newProposal,
    ending24h: raw.ending24h,
    ending1h: raw.ending1h,
  };
}

export function savePreferences(
  walletAddress: string,
  input: {
    events?: unknown;
    quietHours?: unknown;
    communityIds?: unknown;
    enabled?: unknown;
  },
): TelegramLink {
  const link = getLinkByWallet(walletAddress);
  if (!link) {
    throw new Error("This wallet is not linked to Telegram.");
  }
  const events = input.events === undefined ? link.events : parseEventPrefs(input.events);
  if (!events) throw new Error("Event preferences are invalid.");
  const quietHours =
    input.quietHours === undefined ? link.quietHours : parseQuietHours(input.quietHours);
  if (!quietHours) throw new Error("Quiet hours are invalid.");
  const communityIds =
    input.communityIds === undefined
      ? link.communityIds
      : normalizeCommunityIds(input.communityIds);
  const enabled = input.enabled === undefined ? link.enabled : input.enabled === true;
  const next: TelegramLink = { ...link, events, quietHours, communityIds, enabled };
  saveLink(next);
  return next;
}

export function disableAllReminders(walletAddress: string): TelegramLink {
  const link = getLinkByWallet(walletAddress);
  if (!link) {
    throw new Error("This wallet is not linked to Telegram.");
  }
  const next: TelegramLink = {
    ...link,
    enabled: false,
    events: { newProposal: false, ending24h: false, ending1h: false },
  };
  saveLink(next);
  return next;
}

export function unlinkWallet(walletAddress: string): boolean {
  return Boolean(deleteLinkByWallet(walletAddress));
}

export function unsubscribeChat(chatId: string): TelegramLink | undefined {
  return deleteLinkByChat(String(chatId));
}

export function canMessageWallet(walletAddress: string): boolean {
  return Boolean(getLinkByWallet(walletAddress));
}

function eventEnabled(link: TelegramLink, kind: GovernanceReminderKind): boolean {
  if (kind === "new_proposal") return link.events.newProposal;
  if (kind === "ending_24h") return link.events.ending24h;
  return link.events.ending1h;
}

function followsCommunity(link: TelegramLink, communityId: string): boolean {
  // An empty list means the wallet opted in without a scoped watchlist yet,
  // so membership communities still receive reminders. A non-empty list is
  // the uploaded watchlist (and any membership ids the client included).
  if (link.communityIds.length === 0) return true;
  return link.communityIds.includes(communityId);
}

export function reminderSkipReason(
  walletAddress: string,
  reminder: GovernanceReminder,
  now: Date = new Date(),
): string | null {
  const link = getLinkByWallet(walletAddress);
  if (!link) return "unlinked";
  if (!link.enabled) return "disabled";
  if (!eventEnabled(link, reminder.kind)) return "event_disabled";
  if (!followsCommunity(link, reminder.communityId)) return "community_not_followed";
  if (isInQuietHours(now, link.quietHours)) return "quiet_hours";
  if (hasDelivered(deliveryKey(walletAddress, reminder.proposalId, reminder.kind))) {
    return "already_delivered";
  }
  return null;
}

export function buildReminderText(reminder: GovernanceReminder): string {
  const url = buildProposalDetailUrl(
    reminder.origin,
    reminder.communityId,
    reminder.proposalId,
  );
  const heading =
    reminder.kind === "new_proposal"
      ? `New proposal in ${reminder.communityName}`
      : reminder.kind === "ending_24h"
        ? `Voting ends in 24 hours · ${reminder.communityName}`
        : `Voting ends in 1 hour · ${reminder.communityName}`;
  return `${heading}\n${reminder.proposalTitle}\n${url}\n\nSend /unsubscribe to stop these reminders.`;
}

export async function defaultTelegramSender(
  chatId: string,
  text: string,
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: false }),
  });
  if (!response.ok) {
    throw new Error(`Telegram sendMessage failed with HTTP ${response.status}.`);
  }
}

export async function deliverTelegramReminder(
  reminder: GovernanceReminder,
  options: { sender?: TelegramSender; now?: Date } = {},
): Promise<ChannelDelivery> {
  const sender = options.sender ?? defaultTelegramSender;
  const now = options.now ?? new Date();
  const skipped: ChannelDelivery["skipped"] = [];
  let attempted = 0;
  let sent = 0;

  for (const link of listLinks()) {
    attempted += 1;
    const reason = reminderSkipReason(link.walletAddress, reminder, now);
    if (reason) {
      skipped.push({ walletAddress: link.walletAddress, reason });
      continue;
    }
    await sender(link.chatId, buildReminderText(reminder));
    markDelivered(deliveryKey(link.walletAddress, reminder.proposalId, reminder.kind));
    sent += 1;
  }

  return { channel: "telegram", attempted, sent, skipped };
}

export async function deliverTelegramReminderToWallet(
  walletAddress: string,
  reminder: GovernanceReminder,
  options: { sender?: TelegramSender; now?: Date } = {},
): Promise<{ sent: boolean; reason: string | null }> {
  if (!canMessageWallet(walletAddress)) {
    return { sent: false, reason: "unlinked" };
  }
  const reason = reminderSkipReason(walletAddress, reminder, options.now ?? new Date());
  if (reason) return { sent: false, reason };
  const link = getLinkByWallet(walletAddress);
  if (!link) return { sent: false, reason: "unlinked" };
  const sender = options.sender ?? defaultTelegramSender;
  await sender(link.chatId, buildReminderText(reminder));
  markDelivered(deliveryKey(walletAddress, reminder.proposalId, reminder.kind));
  return { sent: true, reason: null };
}

function parseStartCode(text: string): string | null {
  const match = text.trim().match(/^\/start(?:@\w+)?(?:\s+([A-Za-z0-9]+))?$/i);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function isCommand(text: string, command: string): boolean {
  return new RegExp(`^/${command}(?:@\\w+)?$`, "i").test(text.trim());
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  options: { sender?: TelegramSender; now?: Date } = {},
): Promise<{ handled: boolean; reply?: string }> {
  const chatId = update.message?.chat?.id;
  const text = update.message?.text;
  if (chatId === undefined || chatId === null || typeof text !== "string") {
    return { handled: false };
  }
  const sender = options.sender ?? defaultTelegramSender;
  const chat = String(chatId);

  const startCode = parseStartCode(text);
  if (text.trim().toLowerCase().startsWith("/start")) {
    if (!startCode) {
      const reply =
        "Open Stolla, generate a one-time Telegram code, then send /start CODE to link this chat to your wallet.";
      await sender(chat, reply);
      return { handled: true, reply };
    }
    try {
      const link = consumeLinkCode(startCode, chat, options.now ?? new Date());
      const reply = `Linked this chat to wallet ${link.walletAddress}. You will get governance reminders for communities you watch or belong to. Send /unsubscribe to stop.`;
      await sender(chat, reply);
      return { handled: true, reply };
    } catch (error) {
      const reply = error instanceof Error ? error.message : "Could not link this chat.";
      await sender(chat, reply);
      return { handled: true, reply };
    }
  }

  if (isCommand(text, "unsubscribe") || isCommand(text, "stop")) {
    const removed = unsubscribeChat(chat);
    const reply = removed
      ? "Unsubscribed. This chat is no longer linked, and Stolla will not send further reminders."
      : "This chat is not linked to a Stolla wallet.";
    await sender(chat, reply);
    return { handled: true, reply };
  }

  if (getWalletByChat(chat)) {
    return { handled: false };
  }
  return { handled: false };
}
