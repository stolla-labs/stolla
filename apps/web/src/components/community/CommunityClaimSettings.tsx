"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  parseAllowlistInput,
  readClaimCampaign,
  saveClaimCampaign,
  type ClaimCampaignMode,
  type ClaimCampaignStatus,
  type CommunityClaimCampaign,
} from "@/lib/community/claimCampaign";

export function CommunityClaimSettings({
  communityId,
  communityOwner,
  actorAddress,
  allowed,
}: {
  communityId: string;
  communityOwner: string;
  actorAddress: string | null | undefined;
  allowed: boolean;
}) {
  const existing = readClaimCampaign(communityId);
  const [campaign, setCampaign] = useState<CommunityClaimCampaign | null>(existing);
  const [mode, setMode] = useState<ClaimCampaignMode>(existing?.mode ?? "allowlist");
  const [status, setStatus] = useState<ClaimCampaignStatus>(existing?.status ?? "open");
  const [supplyCap, setSupplyCap] = useState<string>(
    String(existing?.supplyCap ?? 100),
  );
  const [allowlistText, setAllowlistText] = useState<string>(
    (existing?.allowlist ?? []).join("\n"),
  );
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!allowed) return null;

  function handleSave(overrideStatus?: ClaimCampaignStatus) {
    setError(null);
    setFeedback(null);
    const parsedAllowlist = parseAllowlistInput(allowlistText);
    if (mode === "allowlist" && parsedAllowlist.invalid.length > 0) {
      setError(
        `Invalid allowlist entry "${parsedAllowlist.invalid[0]}". Expected Stellar G... addresses.`,
      );
      return;
    }

    const nextStatus = overrideStatus ?? status;
    try {
      const saved = saveClaimCampaign(communityId, {
        actorAddress,
        communityOwner,
        mode,
        status: nextStatus,
        supplyCap: Number(supplyCap),
        allowlist: mode === "allowlist" ? parsedAllowlist.valid : [],
      });
      setCampaign(saved);
      setStatus(saved.status);
      setFeedback(
        `Claim campaign saved (${saved.mode}, status: ${saved.status}). Share /communities/${communityId}/claim.`,
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not save claim campaign.",
      );
    }
  }

  return (
    <section
      aria-labelledby="claim-campaign-settings-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2
        id="claim-campaign-settings-heading"
        className="text-lg font-semibold text-slate-100"
      >
        Member self-claim campaign
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Publish an allowlist or open claim cap so eligible wallets can self-claim on{" "}
        <code className="font-mono text-slate-300">/communities/{communityId}/claim</code>.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="claim-mode" className="block text-xs font-medium text-slate-300">
            Claim policy
          </label>
          <select
            id="claim-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as ClaimCampaignMode)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          >
            <option value="allowlist">Allowlist only</option>
            <option value="open">Open within supply cap</option>
          </select>
        </div>
        <div>
          <label htmlFor="claim-status" className="block text-xs font-medium text-slate-300">
            Campaign state
          </label>
          <select
            id="claim-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as ClaimCampaignStatus)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          >
            <option value="open">Open</option>
            <option value="paused">Paused</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div>
          <label htmlFor="claim-cap" className="block text-xs font-medium text-slate-300">
            Supply cap
          </label>
          <input
            id="claim-cap"
            type="number"
            min={1}
            value={supplyCap}
            onChange={(e) => setSupplyCap(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-sm text-slate-100"
          />
        </div>
      </div>

      {mode === "allowlist" && (
        <div className="mt-3">
          <label htmlFor="claim-allowlist" className="block text-xs font-medium text-slate-300">
            Allowlist addresses (CSV, newline, or JSON array)
          </label>
          <textarea
            id="claim-allowlist"
            rows={4}
            value={allowlistText}
            onChange={(e) => setAllowlistText(e.target.value)}
            placeholder="G..., G..."
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-xs text-slate-100"
          />
        </div>
      )}

      {campaign && (
        <p className="mt-2 text-xs text-slate-400">
          Claimed so far: {campaign.claimedWallets.length} / {campaign.supplyCap}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className="mt-3 text-xs text-emerald-300">
          {feedback}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <AppButton type="button" tone="secondary" onClick={() => handleSave()}>
          Save campaign
        </AppButton>
        {campaign && campaign.status === "open" && (
          <AppButton
            type="button"
            tone="secondary"
            onClick={() => handleSave("paused")}
          >
            Pause campaign
          </AppButton>
        )}
        {campaign && campaign.status !== "closed" && (
          <AppButton
            type="button"
            tone="secondary"
            onClick={() => handleSave("closed")}
          >
            Close campaign
          </AppButton>
        )}
      </div>
    </section>
  );
}
