"use client";

import { useState } from "react";
import {
  createDefaultTelegramPreferences,
  TELEGRAM_PRIVACY_NOTE,
  type TelegramReminderPreferences,
} from "@/lib/notifications/telegram-reminders";

export interface TelegramRemindersPanelProps {
  walletAddress: string;
}

export function TelegramRemindersPanel({
  walletAddress,
}: TelegramRemindersPanelProps) {
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [botUrl, setBotUrl] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);
  const [prefs, setPrefs] = useState<TelegramReminderPreferences>(() =>
    createDefaultTelegramPreferences(),
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerateLink() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/notifications/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_link", walletAddress }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        botUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.code) {
        setError(data.error ?? "Failed to create Telegram link code.");
        return;
      }
      setLinkCode(data.code);
      setBotUrl(data.botUrl ?? null);
      setFeedback("Send this one-time code to the Telegram bot to link your wallet.");
    } catch {
      setError("Network error while creating Telegram link code.");
    } finally {
      setSaving(false);
    }
  }

  async function updatePrefs(patch: Partial<TelegramReminderPreferences>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_preferences",
          walletAddress,
          preferences: next,
        }),
      });
      if (!res.ok) {
        setError("Could not save Telegram reminder preferences.");
        return;
      }
      setFeedback("Telegram reminder preferences saved.");
    } catch {
      setError("Network error while saving Telegram preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDisableAll() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable_all", walletAddress }),
      });
      if (!res.ok) {
        setError("Failed to disable Telegram reminders.");
        return;
      }
      setPrefs({
        ...prefs,
        enabled: false,
        newProposal: false,
        ending24h: false,
        ending1h: false,
      });
      setLinked(false);
      setFeedback("All Telegram reminders disabled.");
    } catch {
      setError("Network error while disabling reminders.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="telegram-reminders-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="telegram-reminders-heading"
            className="text-lg font-semibold text-slate-100"
          >
            Telegram vote reminders
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Opt into governance alerts for watched and joined communities.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDisableAll}
          disabled={saving}
          className="rounded-lg border border-rose-500/50 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-950/40 disabled:opacity-50"
        >
          Disable all reminders
        </button>
      </div>

      <p className="mt-3 rounded-lg border border-slate-700/70 bg-slate-900/50 p-3 text-xs text-slate-300">
        {TELEGRAM_PRIVACY_NOTE}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleGenerateLink}
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {linked ? "Relink Telegram" : "Generate Telegram link code"}
        </button>
        {linkCode && (
          <div className="text-xs text-slate-200">
            One-time code:{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono">
              {linkCode}
            </code>
            {botUrl && (
              <a
                href={botUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-2 text-indigo-300 underline"
              >
                Open bot
              </a>
            )}
          </div>
        )}
      </div>

      <fieldset className="mt-4 grid gap-2 text-xs text-slate-200 sm:grid-cols-3">
        <legend className="mb-1 text-xs font-medium text-slate-300">
          Reminder triggers
        </legend>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={prefs.newProposal}
            onChange={(e) =>
              void updatePrefs({
                newProposal: e.target.checked,
                enabled: e.target.checked || prefs.ending24h || prefs.ending1h,
              })
            }
          />
          New proposal
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={prefs.ending24h}
            onChange={(e) =>
              void updatePrefs({
                ending24h: e.target.checked,
                enabled: prefs.newProposal || e.target.checked || prefs.ending1h,
              })
            }
          />
          Voting ends in 24h
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={prefs.ending1h}
            onChange={(e) =>
              void updatePrefs({
                ending1h: e.target.checked,
                enabled: prefs.newProposal || prefs.ending24h || e.target.checked,
              })
            }
          />
          Voting ends in 1h
        </label>
      </fieldset>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-300">
        <label className="inline-flex items-center gap-1.5">
          Quiet hours start (UTC)
          <input
            type="number"
            min={0}
            max={23}
            aria-label="Quiet hours start UTC"
            value={prefs.quietHoursStartUtc ?? ""}
            onChange={(e) =>
              void updatePrefs({
                quietHoursStartUtc:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
            className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1"
          />
        </label>
        <label className="inline-flex items-center gap-1.5">
          Quiet hours end (UTC)
          <input
            type="number"
            min={0}
            max={23}
            aria-label="Quiet hours end UTC"
            value={prefs.quietHoursEndUtc ?? ""}
            onChange={(e) =>
              void updatePrefs({
                quietHoursEndUtc:
                  e.target.value === "" ? null : Number(e.target.value),
              })
            }
            className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1"
          />
        </label>
      </div>

      {feedback && (
        <p className="mt-3 text-xs text-emerald-300">{feedback}</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {error}
        </p>
      )}
    </section>
  );
}
