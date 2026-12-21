import { TelegramRemindersPanel } from "@/components/notifications/TelegramRemindersPanel";

export default function ReminderSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-100">Vote reminders</h1>
      <p className="mt-2 text-slate-400">
        Wallet-linked Telegram opt-in for governance events on communities you watch.
      </p>
      <div className="mt-6">
        <TelegramRemindersPanel />
      </div>
    </div>
  );
}
