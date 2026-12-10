"use client";

import { useState } from "react";
import type { DigestCommunityScope } from "@/lib/notifications/weekly-digest";

export interface WeeklyDigestPanelProps {
  walletAddress: string;
}

export function WeeklyDigestPanel({ walletAddress }: WeeklyDigestPanelProps) {
  const [email, setEmail] = useState("");
  const [scope, setScope] = useState<DigestCommunityScope>("watched_only");
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [verified, setVerified] = useState(false);
  const [unsubscribed, setUnsubscribed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSaveEmail(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/notifications/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          walletAddress,
          email,
          scope,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        verified?: boolean;
        verificationToken?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Failed to save email for weekly digest.");
        return;
      }
      setVerified(Boolean(data.verified));
      setUnsubscribed(false);
      setVerificationToken(data.verificationToken ?? null);
      if (data.verificationToken) {
        setTokenInput(data.verificationToken);
      }
      setFeedback("Verification required before weekly digests are sent.");
    } catch {
      setError("Network error while saving weekly digest email.");
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          token: tokenInput,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        verified?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Invalid verification token.");
        return;
      }
      setVerified(true);
      setVerificationToken(null);
      setFeedback("Email verified. Weekly governance digest is active.");
    } catch {
      setError("Network error while verifying email.");
    } finally {
      setSaving(false);
    }
  }

  async function handleScopeChange(nextScope: DigestCommunityScope) {
    setScope(nextScope);
    if (!email.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_preferences",
          walletAddress,
          scope: nextScope,
        }),
      });
      if (res.ok) {
        setFeedback("Digest community filter saved.");
      }
    } catch {
      setError("Network error updating digest preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnsubscribe() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/notifications/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unsubscribe",
          walletAddress,
        }),
      });
      if (!res.ok) {
        setError("Failed to unsubscribe from weekly digest.");
        return;
      }
      setUnsubscribed(true);
      setFeedback("Unsubscribed from weekly governance email digests.");
    } catch {
      setError("Network error while unsubscribing.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="weekly-digest-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="weekly-digest-heading"
            className="text-lg font-semibold text-slate-100"
          >
            Weekly governance email digest
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            One weekly summary of new proposals, ending-soon votes, and membership updates. Unverified emails never receive digests.
          </p>
        </div>
        {email && !unsubscribed && (
          <button
            type="button"
            onClick={() => void handleUnsubscribe()}
            disabled={saving}
            className="rounded-lg border border-rose-500/50 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-950/40 disabled:opacity-50"
          >
            One-click opt out
          </button>
        )}
      </div>

      <form onSubmit={(e) => void handleSaveEmail(e)} className="mt-4 flex flex-wrap gap-2">
        <label htmlFor="weekly-digest-email" className="sr-only">
          Digest email address
        </label>
        <input
          id="weekly-digest-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          Save digest email
        </button>
      </form>

      <fieldset className="mt-4 flex flex-wrap gap-4 text-xs text-slate-200">
        <legend className="mb-1 text-xs font-medium text-slate-300">
          Communities included
        </legend>
        <label className="inline-flex items-center gap-2">
          <input
            type="radio"
            name="digest-scope"
            checked={scope === "watched_only"}
            onChange={() => void handleScopeChange("watched_only")}
          />
          Watched communities only
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="radio"
            name="digest-scope"
            checked={scope === "memberships"}
            onChange={() => void handleScopeChange("memberships")}
          />
          Memberships only
        </label>
      </fieldset>

      {verificationToken && !verified && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-700/60 bg-amber-950/20 p-3 text-xs text-amber-200">
          <span>Verify email with token:</span>
          <input
            type="text"
            aria-label="Verification token"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={saving}
            className="rounded border border-amber-500/60 px-2.5 py-1 font-medium"
          >
            Verify email
          </button>
        </div>
      )}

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
