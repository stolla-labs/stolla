"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { useWallet } from "@/context/WalletProvider";
import { readCommunityWatchlist } from "@/lib/community-watchlist";
import type { QuietHours } from "@/lib/notifications/quiet-hours";

type EventPrefs = {
  newProposal: boolean;
  ending24h: boolean;
  ending1h: boolean;
};

type Status = {
  linked: boolean;
  enabled: boolean;
  events: EventPrefs;
  quietHours: QuietHours;
  communityIds: string[];
  botUsername: string | null;
};

type LinkPayload = {
  code: string;
  expiresAt: string;
  botUsername: string | null;
  startUrl: string | null;
};

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

async function readJson<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with HTTP ${response.status}.`);
  }
  return payload;
}

export function TelegramRemindersPanel() {
  const { address, connect, isConnecting } = useWallet();
  const [status, setStatus] = useState<Status | null>(null);
  const [link, setLink] = useState<LinkPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const watchIds = useMemo(
    () => (address ? readCommunityWatchlist(address).map((entry) => entry.communityId) : []),
    [address],
  );

  const loadStatus = useCallback(async (wallet: string) => {
    const payload = await readJson<Status>(
      await fetch(`/api/notifications/telegram?wallet=${encodeURIComponent(wallet)}`, {
        cache: "no-store",
      }),
    );
    setStatus(payload);
    return payload;
  }, []);

  useEffect(() => {
    if (!address) return;
    let active = true;
    // Deferred so the first paint is not a synchronous setState in the effect.
    queueMicrotask(() => {
      if (!active) return;
      void loadStatus(address).catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load reminder settings.");
        }
      });
    });
    return () => {
      active = false;
    };
  }, [address, loadStatus]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!address) {
    return (
      <section
        aria-labelledby="telegram-reminders-heading"
        className="rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      >
        <h2 id="telegram-reminders-heading" className="text-lg font-semibold text-slate-100">
          Telegram vote reminders
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Connect your wallet to opt into Telegram reminders for watched communities.
        </p>
        <AppButton className="mt-4" onClick={() => void connect()} disabled={isConnecting}>
          {isConnecting ? "Connecting…" : "Connect wallet"}
        </AppButton>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="telegram-reminders-heading"
      className="rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
    >
      <h2 id="telegram-reminders-heading" className="text-lg font-semibold text-slate-100">
        Telegram vote reminders
      </h2>
      <p className="mt-2 text-sm text-slate-400">
        Opt in to “new proposal” and “voting ends in 24h / 1h” messages for communities you
        watch. Reminders include a deep link to the proposal detail page.
      </p>
      <p className="mt-3 rounded-lg border border-slate-700 bg-slate-950/40 p-3 text-sm text-slate-300">
        Privacy: Stolla stores a mapping between this wallet address and your Telegram chat
        id, plus the reminder preferences on this page. Chat ids are not shown in the dApp.
        Unlinked wallets are never messaged. Send /unsubscribe in Telegram, or unlink here,
        to delete the mapping.
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
      {notice ? <LiveStatus className="mt-3 text-sm text-emerald-300">{notice}</LiveStatus> : null}

      {!status ? (
        <p role="status" className="mt-4 text-sm text-slate-400">
          Loading reminder settings…
        </p>
      ) : !status.linked ? (
        <div className="mt-4 space-y-3">
          <AppButton
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const payload = await readJson<LinkPayload>(
                  await fetch("/api/notifications/telegram", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "create-link",
                      walletAddress: address,
                      communityIds: watchIds,
                    }),
                  }),
                );
                setLink(payload);
                setNotice("One-time code generated. Start the bot, then refresh status.");
              })
            }
          >
            Generate Telegram link code
          </AppButton>
          {link ? (
            <div className="rounded-lg border border-indigo-800/70 bg-indigo-950/30 p-3 text-sm text-slate-200">
              <p>
                Code: <span className="font-mono text-indigo-200">{link.code}</span>
              </p>
              <p className="mt-1 text-slate-400">Expires {new Date(link.expiresAt).toLocaleString()}.</p>
              {link.startUrl ? (
                <a
                  className="mt-2 inline-block text-indigo-300 underline"
                  href={link.startUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open Telegram and start the bot
                </a>
              ) : (
                <p className="mt-2 text-slate-400">
                  Send <span className="font-mono">/start {link.code}</span> to the Stolla bot.
                </p>
              )}
              <AppButton
                tone="secondary"
                className="mt-3"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const next = await loadStatus(address);
                    setNotice(next.linked ? "Telegram is linked." : "Still waiting for the bot start.");
                  })
                }
              >
                Refresh link status
              </AppButton>
            </div>
          ) : null}
        </div>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const next = await readJson<Status>(
                await fetch("/api/notifications/telegram", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "save-preferences",
                    walletAddress: address,
                    events: status.events,
                    quietHours: status.quietHours,
                    communityIds: watchIds.length > 0 ? watchIds : status.communityIds,
                    enabled: status.enabled,
                  }),
                }),
              );
              setStatus(next);
              setNotice("Reminder preferences saved.");
            });
          }}
        >
          <p className="text-sm text-slate-300">
            Status: {status.enabled ? "Reminders on" : "All reminders disabled"}
          </p>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-200">Event types</legend>
            {(
              [
                ["newProposal", "New proposal"],
                ["ending24h", "Voting ends in 24 hours"],
                ["ending1h", "Voting ends in 1 hour"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={status.events[key]}
                  onChange={(event) =>
                    setStatus({
                      ...status,
                      events: { ...status.events, [key]: event.target.checked },
                    })
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-200">Quiet hours (UTC)</legend>
            <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={status.quietHours.enabled}
                onChange={(event) =>
                  setStatus({
                    ...status,
                    quietHours: { ...status.quietHours, enabled: event.target.checked },
                  })
                }
              />
              Hold reminders during quiet hours
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm text-slate-300">
                Start hour
                <select
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
                  value={status.quietHours.startHour}
                  onChange={(event) =>
                    setStatus({
                      ...status,
                      quietHours: {
                        ...status.quietHours,
                        startHour: Number(event.target.value),
                      },
                    })
                  }
                >
                  {HOURS.map((hour) => (
                    <option key={hour} value={hour}>
                      {String(hour).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm text-slate-300">
                End hour
                <select
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
                  value={status.quietHours.endHour}
                  onChange={(event) =>
                    setStatus({
                      ...status,
                      quietHours: {
                        ...status.quietHours,
                        endHour: Number(event.target.value),
                      },
                    })
                  }
                >
                  {HOURS.map((hour) => (
                    <option key={hour} value={hour}>
                      {String(hour).padStart(2, "0")}:00
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
          <p className="text-xs text-slate-500">
            Followed communities:{" "}
            {(watchIds.length > 0 ? watchIds : status.communityIds).length || 0}. Pin communities
            you watch or belong to so reminders stay scoped; an empty list covers every community.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <AppButton type="submit" disabled={busy}>
              Save preferences
            </AppButton>
            <AppButton
              type="button"
              tone="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const next = await readJson<Status>(
                    await fetch("/api/notifications/telegram", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "disable-all",
                        walletAddress: address,
                      }),
                    }),
                  );
                  setStatus(next);
                  setNotice("All reminders disabled.");
                })
              }
            >
              Disable all reminders
            </AppButton>
            <AppButton
              type="button"
              tone="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const next = await readJson<Status>(
                    await fetch("/api/notifications/telegram", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "unlink",
                        walletAddress: address,
                      }),
                    }),
                  );
                  setStatus(next);
                  setLink(null);
                  setNotice("Telegram unlinked. This wallet will not be messaged.");
                })
              }
            >
              Unlink Telegram
            </AppButton>
          </div>
        </form>
      )}
    </section>
  );
}
