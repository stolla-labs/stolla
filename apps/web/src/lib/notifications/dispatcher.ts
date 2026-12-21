import type {
  ChannelDelivery,
  GovernanceReminder,
  ReminderChannel,
} from "./types";

/**
 * Fan-out for governance reminders. Telegram registers itself on first
 * dispatch; Discord (#482) can register a second channel later without
 * changing this interface.
 */

const channels = new Map<string, ReminderChannel>();

export function registerReminderChannel(channel: ReminderChannel): void {
  channels.set(channel.id, channel);
}

export function unregisterReminderChannel(id: string): void {
  channels.delete(id);
}

export function listReminderChannels(): string[] {
  return [...channels.keys()];
}

export function resetReminderChannels(): void {
  channels.clear();
}

export async function dispatchGovernanceReminder(
  reminder: GovernanceReminder,
): Promise<ChannelDelivery[]> {
  const deliveries: ChannelDelivery[] = [];
  for (const channel of channels.values()) {
    deliveries.push(await channel.deliver(reminder));
  }
  return deliveries;
}
