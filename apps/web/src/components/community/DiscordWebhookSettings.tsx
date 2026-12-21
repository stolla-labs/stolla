"use client";

import { useCallback, useEffect, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  DISCORD_ALERT_EVENTS,
  DEFAULT_DISCORD_EVENT_TOGGLES,
  type DiscordAlertEvent,
  type DiscordEventToggles,
} from "@/lib/discord-alerts/types";

const EVENT_LABELS: Record<DiscordAlertEvent, string> = {
  proposalCreated: "New proposals",
  voteEnding24h: "24 hour vote-ending reminder",
  voteEnding1h: "1 hour vote-ending reminder",
  proposalQueued: "Proposal queued",
  proposalExecuted: "Proposal executed",
  proposalCancelled: "Proposal cancelled",
};

export function DiscordWebhookSettings({
  communityId,
  ownerAddress,
}: {
  communityId: string;
  ownerAddress: string;
}) {
  const [configured, setConfigured] = useState(false);
  const [events, setEvents] = useState<DiscordEventToggles>({
    ...DEFAULT_DISCORD_EVENT_TOGGLES,
  });
  const [webhookUrl, setWebhookUrl] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const headers = {
    "Content-Type": "application/json",
    "X-Stolla-Owner-Address": ownerAddress,
  };

  const load = useCallback(async () => {
    const response = await fetch(`/api/communities/${communityId}/discord-webhook`, {
      headers: { "X-Stolla-Owner-Address": ownerAddress },
    });
    const body = (await response.json()) as {
      configured?: boolean;
      events?: DiscordEventToggles;
      error?: { message?: string };
    };
    if (!response.ok) {
      setError(body.error?.message ?? "Could not load Discord alert settings.");
      return;
    }
    setConfigured(Boolean(body.configured));
    if (body.events) setEvents({ ...DEFAULT_DISCORD_EVENT_TOGGLES, ...body.events });
  }, [communityId, ownerAddress]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  async function save() {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch(`/api/communities/${communityId}/discord-webhook`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim() || undefined,
          events,
        }),
      });
      const body = (await response.json()) as {
        configured?: boolean;
        events?: DiscordEventToggles;
        error?: { message?: string };
      };
      if (!response.ok) {
        setError(body.error?.message ?? "Could not save the Discord webhook.");
        return;
      }
      setConfigured(Boolean(body.configured));
      if (body.events) setEvents(body.events);
      setWebhookUrl("");
      setStatus("Discord webhook saved. The URL stays on the server.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch(`/api/communities/${communityId}/discord-webhook`, {
        method: "POST",
        headers,
      });
      const body = (await response.json()) as { ok?: boolean; error?: { message?: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "The test ping failed.");
        return;
      }
      setStatus("Test ping sent to Discord.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const response = await fetch(`/api/communities/${communityId}/discord-webhook`, {
        method: "DELETE",
        headers,
      });
      const body = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) {
        setError(body.error?.message ?? "Could not remove the Discord webhook.");
        return;
      }
      setConfigured(false);
      setWebhookUrl("");
      setEvents({ ...DEFAULT_DISCORD_EVENT_TOGGLES });
      setStatus("Discord webhook removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="discord-webhook-title"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
    >
      <h2 id="discord-webhook-title" className="font-semibold text-slate-100">
        Discord proposal alerts
      </h2>
      <p className="mt-2 text-sm text-slate-400">
        Register an incoming webhook for new proposals, lifecycle updates, and 24 hour or 1 hour
        vote-ending reminders. The webhook URL is stored encrypted on the server and is never
        returned to the browser.
      </p>
      <p className="mt-2 text-xs text-slate-500">
        Status: {configured ? "webhook configured" : "no webhook configured"}
      </p>
      <label className="mt-4 block text-sm text-slate-300" htmlFor="discord-webhook-url">
        Discord webhook URL
      </label>
      <input
        id="discord-webhook-url"
        type="password"
        autoComplete="off"
        value={webhookUrl}
        onChange={(event) => setWebhookUrl(event.target.value)}
        placeholder={configured ? "Leave blank to keep the saved webhook" : "https://discord.com/api/webhooks/…"}
        className="mt-1 w-full min-w-0 rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-slate-100"
      />
      <fieldset className="mt-4">
        <legend className="text-sm text-slate-300">Event types</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {DISCORD_ALERT_EVENTS.map((event) => (
            <label key={event} className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={events[event]}
                onChange={(change) =>
                  setEvents((current) => ({ ...current, [event]: change.target.checked }))
                }
              />
              {EVENT_LABELS[event]}
            </label>
          ))}
        </div>
      </fieldset>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
      {status ? <p className="mt-3 text-sm text-emerald-300">{status}</p> : null}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <AppButton type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : configured ? "Update webhook" : "Save webhook"}
        </AppButton>
        <AppButton
          type="button"
          tone="secondary"
          disabled={busy || !configured}
          onClick={() => void sendTest()}
        >
          Send test ping
        </AppButton>
        <AppButton
          type="button"
          tone="danger"
          disabled={busy || !configured}
          onClick={() => void remove()}
        >
          Remove webhook
        </AppButton>
      </div>
    </section>
  );
}
