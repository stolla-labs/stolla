import { registerReminderChannel } from "./dispatcher";
import { deliverTelegramReminder } from "./telegram";

let telegramRegistered = false;

/** Register built-in channels. Discord can call registerReminderChannel later. */
export function ensureDefaultReminderChannels(): void {
  if (telegramRegistered) return;
  registerReminderChannel({
    id: "telegram",
    deliver: (reminder) => deliverTelegramReminder(reminder),
  });
  telegramRegistered = true;
}

export function resetDefaultReminderChannelsFlag(): void {
  telegramRegistered = false;
}
