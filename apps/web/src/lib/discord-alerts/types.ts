/** Discord proposal alert types for issue #482. */

export const DISCORD_ALERT_EVENTS = [
  "proposalCreated",
  "voteEnding24h",
  "voteEnding1h",
  "proposalQueued",
  "proposalExecuted",
  "proposalCancelled",
] as const;

export type DiscordAlertEvent = (typeof DISCORD_ALERT_EVENTS)[number];

export type DiscordEventToggles = Record<DiscordAlertEvent, boolean>;

export const DEFAULT_DISCORD_EVENT_TOGGLES: DiscordEventToggles = {
  proposalCreated: true,
  voteEnding24h: true,
  voteEnding1h: true,
  proposalQueued: true,
  proposalExecuted: true,
  proposalCancelled: true,
};

export type StoredDiscordWebhook = {
  ciphertext: string;
  iv: string;
  tag: string;
  events: DiscordEventToggles;
  /** ProposalCreated events at or below this ledger are not replayed. */
  alertFromLedger: number;
  updatedAt: string;
};

export type DiscordWebhookPublicStatus = {
  configured: boolean;
  events: DiscordEventToggles;
};

export type DiscordEmbed = {
  title: string;
  description: string;
  url: string;
  color: number;
};

export type DiscordWebhookPayload = {
  embeds: DiscordEmbed[];
};

export type DiscordCommunityRef = {
  id: string;
  owner: string;
  governorContract: string;
  name: string | null;
};

export const DISCORD_EMBED_COLOR = 0x4f46e5;

/** Documented dispatcher cadence. Callers should invoke dispatch at least this often. */
export const DISCORD_DISPATCH_INTERVAL_MS = 60_000;

export const REMINDER_24H_MS = 24 * 60 * 60 * 1000;
export const REMINDER_1H_MS = 60 * 60 * 1000;
