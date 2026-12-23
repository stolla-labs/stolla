"use client";
import { readMetadataOverlay } from "@/lib/community/settings";
import { publishChanges, summarize } from "@/lib/community/changes";
import { appendAudit } from "@/lib/community/owner-audit";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { OwnerAudit } from "@/components/community/OwnerAudit";
import { CommunityInviteLinkBuilder } from "@/components/community/CommunityInviteLinkBuilder";
import { CreatorAnalyticsPanel } from "@/components/community/CreatorAnalyticsPanel";
import { DiscordWebhookSettings } from "@/components/community/DiscordWebhookSettings";
import { OwnerOnboardingRestore } from "@/components/community/OwnerOnboardingRestore";
import { useWallet } from "@/context/WalletProvider";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import { previewCommunityMetadata, publishCommunityMetadata } from "@/lib/community/publishMetadata";
import type { CommunityMetadataDraft } from "@/lib/community/schema";
import {
  canEditCommunitySettings,
  retainSettingsDraft,
  writeMetadataOverlay,
} from "@/lib/community/settings";
import type { Community } from "@/lib/community/types";
import { createIpfsPinClient } from "@/lib/ipfs/pin";
import { mapPinError } from "@/lib/transactionErrors";

function draftFrom(name: string, description: string, symbol: string): CommunityMetadataDraft {
  return {
    name,
    symbol: symbol || "COMM",
    description,
    externalLinkLabel: "",
    externalLinkUrl: "",
  };
}

export default function CommunitySettingsPage() {
  const params = useParams<{ id: string }>();
  const registry = useCommunityRegistry();
  const { address, signMessage } = useWallet();
  const [community, setCommunity] = useState<Community | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [hashPreview, setHashPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [showErrorDetail, setShowErrorDetail] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pinning, setPinning] = useState(false);

  const load = useCallback(async () => {
    const result = await registry.get(params.id);
    if (result.status !== "found") return;
    setCommunity(result.community);
    const existing = readMetadataOverlay(result.community.record.id);
    setName(existing?.name ?? result.community.metadata?.name ?? "");
    setDescription(existing?.description ?? result.community.metadata?.description ?? "");
  }, [params.id, registry]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  const owner = community?.record.communityOwner ?? null;
  const allowed = canEditCommunitySettings(address, owner);

  async function refreshPreview(nextName: string, nextDescription: string) {
    const preview = await previewCommunityMetadata(
      draftFrom(nextName, nextDescription, community?.metadata?.name?.slice(0, 4) ?? "COMM"),
    );
    setHashPreview(preview.metadataHash);
  }

  async function save() {
    if (!community || !allowed || !address) return;
    const draft = retainSettingsDraft({ name, description });
    setPinning(true);
    setError(null);
    setErrorDetail(null);
    setShowErrorDetail(false);
    setSaved(false);
    try {
      const published = await publishCommunityMetadata(
        draftFrom(draft.name, draft.description, "COMM"),
        null,
        createIpfsPinClient(),
      );
      const previous = readMetadataOverlay(community.record.id) ?? community.metadata ?? { name: "", description: "" };
      await publishChanges(community.record.id, {
        actor: address, at: Date.now(), changes: summarize(previous, draft),
      }, signMessage);
      writeMetadataOverlay(community.record.id, {
        name: draft.name,
        description: draft.description,
        metadataUri: published.payload.metadataUri,
        metadataHash: published.payload.metadataHash,
      });
      setHashPreview(published.payload.metadataHash);
      appendAudit(community.record.id,address,owner,"settings");
      setSaved(true);
    } catch (cause) {
      retainSettingsDraft(draft);
      setName(draft.name);
      setDescription(draft.description);
      const mapped = mapPinError(cause);
      setError(
        mapped.category === "unknown"
          ? "Pin failed. Your draft is still here."
          : mapped.message,
      );
      setErrorDetail(mapped.diagnostic);
      setShowErrorDetail(mapped.category === "unknown" && mapped.showDetail);
    } finally {
      setPinning(false);
    }
  }

  // The (app) route group's layout already renders the page's single
  // <main id="main-content">, so every branch below returns a <div>, not a
  // second <main> — see #405.

  if (!community) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-slate-400">Loading settings…</div>;
  }

  if (!allowed) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-100">Community settings</h1>
        <p role="alert" className="mt-3 text-sm text-amber-200">
          Only the community owner can update metadata.
        </p>
        <Link href={`/communities/${community.record.id}`} className="mt-4 inline-block text-sm text-indigo-300">
          Back to community
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-slate-100">Community settings</h1>
      <p className="mt-2 text-sm text-slate-400">
        Pin updated metadata and review the hash. The factory does not expose a post-launch URI writer yet, so this page stores the prepared URI and hash for the community detail view without redeploying WASM.
      </p>
      <label className="mt-6 block text-sm text-slate-300" htmlFor="settings-name">
        Name
      </label>
      <input
        id="settings-name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          void refreshPreview(event.target.value, description);
        }}
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-slate-100"
      />
      <label className="mt-4 block text-sm text-slate-300" htmlFor="settings-description">
        Description
      </label>
      <textarea
        id="settings-description"
        value={description}
        onChange={(event) => {
          setDescription(event.target.value);
          void refreshPreview(name, event.target.value);
        }}
        rows={4}
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-slate-100"
      />
      {hashPreview ? (
        <p className="mt-3 break-all font-mono text-xs text-slate-400">Hash preview: {hashPreview}</p>
      ) : null}
      {error ? (
        <div role="alert" className="mt-3 text-sm text-rose-300">
          <p>{error}</p>
          {showErrorDetail && errorDetail ? (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer">Technical detail</summary>
              <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono [overflow-wrap:anywhere]">
                {errorDetail}
              </pre>
            </details>
          ) : null}
        </div>
      ) : null}
      {saved ? (
        <p className="mt-3 text-sm text-emerald-300">Metadata updated for this session. Open the community page to see it.</p>
      ) : null}
      <AppButton type="button" className="mt-4" disabled={pinning} onClick={() => void save()}>
        {pinning ? "Pinning…" : "Update metadata"}
      </AppButton>
      <div className="mt-6">
        <p className="text-sm text-slate-400">Saving changed fields requires signing a public summary of field names and character counts.</p>
        <OwnerAudit id={community.record.id} address={address} owner={owner}/>
        <CommunityInviteLinkBuilder owner={community.record.communityOwner} communityId={community.record.id} />
      </div>
      <OwnerOnboardingRestore
        communityId={community.record.id}
        communityOwner={community.record.communityOwner}
      />
      <CreatorAnalyticsPanel
        communityId={community.record.id}
        owner={community.record.communityOwner}
        nftContractId={community.record.nftContract}
        governorContractId={community.record.governorContract}
        createdAtLedger={community.record.createdAtLedger}
        viewerAddress={address}
      />
      {address ? (
        <DiscordWebhookSettings communityId={community.record.id} ownerAddress={address} />
      ) : null}
    </div>
  );
}
