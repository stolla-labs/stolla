/**
 * Shared governance reminder types.
 *
 * Discord webhooks (#482) and Telegram opt-in (#483) both emit the same
 * proposal lifecycle events. Channels register against this dispatcher so a
 * later Discord worker can reuse the payload without depending on Telegram.
 */

export const GOVERNANCE_REMINDER_KINDS = [
  "new_proposal",
  "ending_24h",
  "ending_1h",
] as const;

export type GovernanceReminderKind = (typeof GOVERNANCE_REMINDER_KINDS)[number];

export type GovernanceReminder = {
  kind: GovernanceReminderKind;
  communityId: string;
  communityName: string;
  proposalId: string;
  proposalTitle: string;
  /** Absolute origin used to build the proposal detail deep link. */
  origin: string;
};

export type ReminderSkip = {
  walletAddress?: string;
  reason: string;
};

export type ChannelDelivery = {
  channel: string;
  attempted: number;
  sent: number;
  skipped: ReminderSkip[];
};

export type ReminderChannel = {
  id: string;
  deliver: (reminder: GovernanceReminder) => Promise<ChannelDelivery>;
};

export function isGovernanceReminderKind(
  value: unknown,
): value is GovernanceReminderKind {
  return (
    typeof value === "string" &&
    (GOVERNANCE_REMINDER_KINDS as readonly string[]).includes(value)
  );
}
