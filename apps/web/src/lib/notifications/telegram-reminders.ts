import { StrKey } from "@stellar/stellar-sdk";

export type GovernanceReminderEventType =
  | "new_proposal"
  | "ending_24h"
  | "ending_1h";

export interface TelegramReminderPreferences {
  enabled: boolean;
  newProposal: boolean;
  ending24h: boolean;
  ending1h: boolean;
  quietHoursStartUtc: number | null;
  quietHoursEndUtc: number | null;
}

export interface TelegramWalletLink {
  walletAddress: string;
  chatId: string;
  linkedAtMs: number;
}

export interface GovernanceReminderInput {
  communityId: string;
  communityName: string;
  proposalId: string;
  proposalTitle: string;
  eventType: GovernanceReminderEventType;
  endsAtLabel?: string;
  appOrigin?: string;
}

export interface GovernanceReminderPayload {
  eventType: GovernanceReminderEventType;
  title: string;
  body: string;
  deepLink: string;
  text: string;
}

export const TELEGRAM_PRIVACY_NOTE =
  "Stored data: your Stellar wallet address, linked Telegram chat ID, notification event toggles, and optional quiet hours. We do not store private keys or unrelated chat history. Send /unsubscribe in Telegram or click Disable all reminders anytime.";

export const LINK_CODE_TTL_MS = 15 * 60 * 1000;

export function createDefaultTelegramPreferences(): TelegramReminderPreferences {
  return {
    enabled: true,
    newProposal: true,
    ending24h: true,
    ending1h: true,
    quietHoursStartUtc: null,
    quietHoursEndUtc: null,
  };
}

export function buildGovernanceReminderPayload(
  input: GovernanceReminderInput,
): GovernanceReminderPayload {
  const path = `/community/${encodeURIComponent(input.communityId)}/proposals/${encodeURIComponent(input.proposalId)}`;
  const deepLink = input.appOrigin
    ? `${input.appOrigin.replace(/\/$/, "")}${path}`
    : path;

  const headingByType: Record<GovernanceReminderEventType, string> = {
    new_proposal: `New proposal in ${input.communityName}`,
    ending_24h: `Voting ends in 24h (${input.communityName})`,
    ending_1h: `Voting ends in 1h (${input.communityName})`,
  };

  const title = headingByType[input.eventType];
  const timingSuffix = input.endsAtLabel ? ` (${input.endsAtLabel})` : "";
  const body = `${input.proposalTitle}${timingSuffix}`;
  const text = `${title}\n${body}\nVote or review: ${deepLink}`;

  return {
    eventType: input.eventType,
    title,
    body,
    deepLink,
    text,
  };
}

export function isWithinQuietHoursUtc(
  hourUtc: number,
  startUtc: number | null,
  endUtc: number | null,
): boolean {
  if (startUtc === null || endUtc === null) return false;
  const h = ((Math.floor(hourUtc) % 24) + 24) % 24;
  const start = ((Math.floor(startUtc) % 24) + 24) % 24;
  const end = ((Math.floor(endUtc) % 24) + 24) % 24;
  if (start === end) return false;
  if (start < end) {
    return h >= start && h < end;
  }
  return h >= start || h < end;
}

interface PendingLinkCode {
  code: string;
  walletAddress: string;
  expiresAtMs: number;
}

export class TelegramReminderStore {
  private readonly codes = new Map<string, PendingLinkCode>();
  private readonly linksByWallet = new Map<string, TelegramWalletLink>();
  private readonly walletByChat = new Map<string, string>();
  private readonly prefsByWallet = new Map<string, TelegramReminderPreferences>();
  private codeCounter = 0;

  createLinkCode(
    walletAddress: string,
    nowMs = Date.now(),
  ): { code: string; expiresAtMs: number } {
    if (!StrKey.isValidEd25519PublicKey(walletAddress)) {
      throw new Error("Invalid Stellar wallet address.");
    }
    this.codeCounter += 1;
    const suffix = this.codeCounter.toString(36).toUpperCase().padStart(4, "0");
    const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = `STOLLA-${suffix}${randomPart}`;
    const expiresAtMs = nowMs + LINK_CODE_TTL_MS;
    this.codes.set(code, { code, walletAddress, expiresAtMs });
    return { code, expiresAtMs };
  }

  getLink(walletAddress: string): TelegramWalletLink | null {
    return this.linksByWallet.get(walletAddress) ?? null;
  }

  getPreferences(walletAddress: string): TelegramReminderPreferences {
    return (
      this.prefsByWallet.get(walletAddress) ??
      createDefaultTelegramPreferences()
    );
  }

  updatePreferences(
    walletAddress: string,
    patch: Partial<TelegramReminderPreferences>,
  ): TelegramReminderPreferences {
    const next: TelegramReminderPreferences = {
      ...this.getPreferences(walletAddress),
      ...patch,
    };
    this.prefsByWallet.set(walletAddress, next);
    return next;
  }

  disableAllReminders(walletAddress: string): TelegramReminderPreferences {
    return this.updatePreferences(walletAddress, {
      enabled: false,
      newProposal: false,
      ending24h: false,
      ending1h: false,
    });
  }

  handleTelegramCommand(params: {
    chatId: string;
    text: string;
    nowMs?: number;
  }): { ok: boolean; action: "linked" | "unsubscribed" | "invalid"; reply: string } {
    const chatId = params.chatId.trim();
    const text = params.text.trim();
    const nowMs = params.nowMs ?? Date.now();

    if (/^\/unsubscribe\b/i.test(text) || /^stop$/i.test(text)) {
      const wallet = this.walletByChat.get(chatId);
      if (wallet) {
        this.linksByWallet.delete(wallet);
        this.walletByChat.delete(chatId);
        this.disableAllReminders(wallet);
      }
      return {
        ok: true,
        action: "unsubscribed",
        reply:
          "You have been unsubscribed from Stolla governance reminders. No further messages will be sent.",
      };
    }

    const startMatch = text.match(/^\/start(?:\s+([A-Z0-9-]+))?$/i);
    if (startMatch?.[1]) {
      const code = startMatch[1].toUpperCase();
      const pending = this.codes.get(code);
      if (!pending || pending.expiresAtMs < nowMs) {
        this.codes.delete(code);
        return {
          ok: false,
          action: "invalid",
          reply: "This link code is invalid or expired. Generate a new code in Stolla.",
        };
      }

      this.codes.delete(code);
      const previousChat = this.linksByWallet.get(pending.walletAddress)?.chatId;
      if (previousChat) {
        this.walletByChat.delete(previousChat);
      }

      this.linksByWallet.set(pending.walletAddress, {
        walletAddress: pending.walletAddress,
        chatId,
        linkedAtMs: nowMs,
      });
      this.walletByChat.set(chatId, pending.walletAddress);
      if (!this.prefsByWallet.has(pending.walletAddress)) {
        this.prefsByWallet.set(
          pending.walletAddress,
          createDefaultTelegramPreferences(),
        );
      } else {
        this.updatePreferences(pending.walletAddress, { enabled: true });
      }

      return {
        ok: true,
        action: "linked",
        reply:
          "Wallet linked! You will receive your selected Stolla vote reminders here. Send /unsubscribe anytime to stop.",
      };
    }

    return {
      ok: false,
      action: "invalid",
      reply: "Send /start <code> to link your wallet or /unsubscribe to opt out.",
    };
  }
}

export const defaultTelegramReminderStore = new TelegramReminderStore();

export type DeliveryGateResult =
  | { allowed: true; chatId: string }
  | {
      allowed: false;
      reason: "unlinked" | "disabled" | "event_disabled" | "quiet_hours";
    };

export function canDeliverTelegramReminder(params: {
  store: TelegramReminderStore;
  walletAddress: string;
  eventType: GovernanceReminderEventType;
  nowUtcHour?: number;
}): DeliveryGateResult {
  const link = params.store.getLink(params.walletAddress);
  if (!link) {
    return { allowed: false, reason: "unlinked" };
  }

  const prefs = params.store.getPreferences(params.walletAddress);
  if (!prefs.enabled) {
    return { allowed: false, reason: "disabled" };
  }

  const eventEnabled =
    (params.eventType === "new_proposal" && prefs.newProposal) ||
    (params.eventType === "ending_24h" && prefs.ending24h) ||
    (params.eventType === "ending_1h" && prefs.ending1h);

  if (!eventEnabled) {
    return { allowed: false, reason: "event_disabled" };
  }

  const hour = params.nowUtcHour ?? new Date().getUTCHours();
  if (
    isWithinQuietHoursUtc(
      hour,
      prefs.quietHoursStartUtc,
      prefs.quietHoursEndUtc,
    )
  ) {
    return { allowed: false, reason: "quiet_hours" };
  }

  return { allowed: true, chatId: link.chatId };
}

export async function dispatchTelegramReminder(params: {
  store: TelegramReminderStore;
  walletAddress: string;
  event: GovernanceReminderInput;
  nowUtcHour?: number;
  sendMessage: (
    chatId: string,
    payload: GovernanceReminderPayload,
  ) => Promise<void>;
}): Promise<
  | { sent: true; chatId: string; payload: GovernanceReminderPayload }
  | { sent: false; reason: string }
> {
  const gate = canDeliverTelegramReminder({
    store: params.store,
    walletAddress: params.walletAddress,
    eventType: params.event.eventType,
    nowUtcHour: params.nowUtcHour,
  });

  if (!gate.allowed) {
    return { sent: false, reason: gate.reason };
  }

  const payload = buildGovernanceReminderPayload(params.event);
  await params.sendMessage(gate.chatId, payload);
  return { sent: true, chatId: gate.chatId, payload };
}
