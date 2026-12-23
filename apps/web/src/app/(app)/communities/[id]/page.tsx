"use client";
import { SettingsHistory } from "@/components/community/SettingsHistory";

import { ContractDirectory } from "@/components/community/ContractDirectory";

import { DeploymentExport } from "@/components/community/DeploymentExport";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CommunityAvatar } from "@/components/CommunityAvatar";
import { CommunityInviteBanner } from "@/components/community/CommunityInviteBanner";
import { CommunityInviteLinkBuilder } from "@/components/community/CommunityInviteLinkBuilder";
import { OwnerOnboardingChecklist } from "@/components/community/OwnerOnboardingChecklist";
import { CommunityOwnershipSettings } from "@/components/community/CommunityOwnershipSettings";
import { PriceOracleDebugPanel } from "@/components/community/PriceOracleDebugPanel";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { Skeleton } from "@/components/ui/Skeleton";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import type {
  CommunityDetailResult,
  CommunityRegistryRecord,
} from "@/lib/community/types";
import {
  buildStellarExplorerContractUrl,
  resolveStellarNetworkId,
} from "@/lib/stellarExplorer";
import { truncateMiddle } from "@/lib/truncate";
import { CommunityMemberRoster } from "@/components/community/CommunityMemberRoster";
import { CreatorAnalyticsPanel } from "@/components/community/CreatorAnalyticsPanel";
import { GuardianControls } from "@/components/community/GuardianControls";
import { readMetadataOverlay } from "@/lib/community/settings";
import { useCommunityWatchlist } from "@/hooks/useCommunityWatchlist";
import { hasInviteIntent } from "@/lib/community/invite";
import { markOwnerOnboardingShareCompleted } from "@/lib/community/ownerOnboarding";
import { useOptionalWallet } from "@/context/WalletProvider";

function ContractAddress({
  label,
  record,
  contractId,
  onCopy,
}: {
  label: string;
  record: CommunityRegistryRecord;
  contractId: string;
  onCopy: (label: string, contractId: string) => void;
}) {
  const explorerUrl = buildStellarExplorerContractUrl(
    contractId,
    resolveStellarNetworkId(),
  );

  return (
    <div className="min-w-0 rounded-lg border border-slate-800 bg-[#0b0f19] p-4">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-2 min-w-0">
        <span
          className="block break-all font-mono text-sm text-slate-200"
          title={contractId}
        >
          {truncateMiddle(contractId, 12, 10)}
        </span>
        <span className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onCopy(label, contractId)}
            className="min-h-11 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
            aria-label={`Copy full ${label} address`}
          >
            Copy address
          </button>
          {explorerUrl && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
              aria-label={`View ${label} on Stellar Expert`}
            >
              View on Stellar Expert
            </a>
          )}
        </span>
      </dd>
      <span className="sr-only">Community {record.id}</span>
    </div>
  );
}

export default function CommunityDetailPage() {
  const params = useParams<{ id: string }>();
  const communityId = params.id;
  const registry = useCommunityRegistry();
  const wallet = useOptionalWallet();
  const [result, setResult] = useState<CommunityDetailResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copyStatus, setCopyStatus] = useState("");
  const watchlist = useCommunityWatchlist();
  const [showInviteBanner, setShowInviteBanner] = useState(false);

  // Read client-side (not via useSearchParams) to match this app's existing
  // convention for URL-driven pages. Purely cosmetic — see
  // lib/community/invite.ts for why this can never grant any privilege.
  useEffect(() => {
    queueMicrotask(() => {
      setShowInviteBanner(hasInviteIntent(window.location.search));
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await registry.get(communityId));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The community registry could not be reached.",
      );
    } finally {
      setLoading(false);
    }
  }, [communityId, registry]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timeout);
  }, [load]);

  async function copyValue(label: string, value: string) {
    setCopyStatus("");
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} copied.`);
    } catch {
      setCopyStatus(`Could not copy ${label.toLowerCase()}.`);
    }
  }

  function copyAddress(label: string, address: string) {
    void copyValue(`${label} address`, address);
  }

  async function shareCommunity(name: string, id: string) {
    setCopyStatus("");
    const canonicalUrl = `${window.location.origin}/communities/${id}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${name} on Stolla`,
          text: `View ${name} on Stolla.`,
          url: canonicalUrl,
        });
        setCopyStatus("Community page shared.");
      } catch {
        setCopyStatus("Could not share the community page.");
      }
      return;
    }
    await copyValue("Community page link", canonicalUrl);
  }

  if (loading && !result) {
    return (
      <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
        <LiveStatus className="sr-only">Loading community details…</LiveStatus>
        <Skeleton variant="shimmer" className="h-8 w-56" />
        <Skeleton variant="shimmer" className="mt-3 h-5 w-full max-w-xl" />
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Skeleton variant="shimmer" className="h-44 w-full" />
          <Skeleton variant="shimmer" className="h-44 w-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
        <section
          role="alert"
          className="rounded-xl border border-rose-800/70 bg-rose-950/40 p-5"
        >
          <h1 className="text-xl font-semibold text-rose-100">
            Community could not be loaded
          </h1>
          <p className="mt-2 break-words text-sm text-rose-200 [overflow-wrap:anywhere]">
            {error}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <AppButton
              type="button"
              tone="danger"
              onClick={() => void load()}
            >
              Retry community request
            </AppButton>
            <AppLinkButton
              href="/communities"
              tone="secondary"
            >
              Back to communities
            </AppLinkButton>
          </div>
        </section>
      </div>
    );
  }

  if (!result || result.status === "not-found") {
    return (
      <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
        <section className="rounded-xl border border-slate-800 bg-[#151b2b] p-6">
          <h1 className="text-xl font-semibold text-slate-100">
            Community not found
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            This ID is malformed or is not present in the canonical registry.
          </p>
          <AppLinkButton
            href="/communities"
            tone="primary"
            className="mt-4"
          >
            Browse communities
          </AppLinkButton>
        </section>
      </div>
    );
  }

  if (result.status === "malformed") {
    return (
      <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
        <section
          role="alert"
          className="rounded-xl border border-amber-800/70 bg-amber-950/40 p-6"
        >
          <h1 className="text-xl font-semibold text-amber-100">
            Community record is malformed
          </h1>
          <p className="mt-2 text-sm text-amber-200">{result.message}</p>
          <Link
            href="/communities"
            className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-amber-700 px-4 py-2 text-sm font-medium text-amber-100 hover:bg-amber-900/50"
          >
            Back to communities
          </Link>
        </section>
      </div>
    );
  }

  const { community } = result;
  const { metadata, metadataError, record, governance } = community;
  const overlay = readMetadataOverlay(record.id);
  const name = overlay?.name ?? metadata?.name ?? `Community ${truncateMiddle(record.id, 8, 6)}`;
  const metadataUri = overlay?.metadataUri ?? record.metadataUri;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl px-4 py-10">
      <Link
        href="/communities"
        className="text-sm text-indigo-300 hover:text-indigo-200"
      >
        ← All communities
      </Link>

      {showInviteBanner && (
        <div className="mt-5">
          <CommunityInviteBanner communityName={name} />
        </div>
      )}

      <OwnerOnboardingChecklist
        communityId={record.id}
        communityOwner={record.communityOwner}
        nftContract={record.nftContract}
        governorContract={record.governorContract}
      />

      <header className="mt-5 flex min-w-0 items-start gap-4">
        <CommunityAvatar
          communityId={record.id}
          name={name}
          logo={metadata?.logo}
          size="detail"
        />
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold text-slate-100 [overflow-wrap:anywhere] sm:text-3xl">
            {name}
          </h1>
          <p className="mt-2 break-all font-mono text-xs text-slate-500">
            {record.id}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <AppButton
              tone="secondary"
              onClick={() => void copyValue("Community ID", record.id)}
              aria-label="Copy full community ID"
            >
              Copy ID
            </AppButton>
            <AppButton
              tone="secondary"
              onClick={() => void shareCommunity(name, record.id)}
              aria-label={`Share ${name} community page`}
            >
              Share page
            </AppButton>
            {watchlist.connected && (
              <AppButton
                tone="secondary"
                onClick={() => watchlist.toggle(record.id, name)}
                aria-pressed={watchlist.isWatched(record.id)}
                aria-label={
                  watchlist.isWatched(record.id)
                    ? `Stop watching ${name} (not a membership action)`
                    : `Watch ${name} to follow its proposals (not a membership action)`
                }
              >
                {watchlist.isWatched(record.id) ? "Watching" : "Watch"}
              </AppButton>
            )}
            <AppLinkButton href={`/communities/${record.id}/settings`} tone="secondary">
              Settings
            </AppLinkButton>
          </div>
        </div>
      </header>

      {record.timelockContract && (
        <GuardianControls timelockId={record.timelockContract} />
      )}

      <LiveStatus className="mt-3 text-sm text-slate-400">
        {copyStatus}
      </LiveStatus>

      {metadata ? (
        <p className="mt-6 break-words leading-7 text-slate-300 [overflow-wrap:anywhere]">
          {metadata.description}
        </p>
      ) : (
        <section
          role="status"
          className="mt-6 rounded-lg border border-amber-800/70 bg-amber-950/40 p-4"
        >
          <h2 className="font-semibold text-amber-100">
            Community metadata is unavailable
          </h2>
          <p className="mt-1 break-words text-sm text-amber-200 [overflow-wrap:anywhere]">
            {metadataError} The verified on-chain registry details remain
            available below.
          </p>
        </section>
      )}

      {metadata && metadata.externalLinks.length > 0 && (
        <nav aria-label="Community links" className="mt-5 flex flex-wrap gap-2">
          {metadata.externalLinks.map((link) => (
            <AppLinkButton
              key={`${link.label}:${link.url}`}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              tone="secondary"
            >
              {link.label}
            </AppLinkButton>
          ))}
        </nav>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <AppLinkButton
          href={`/communities/${record.id}/claim`}
          tone="secondary"
        >
          Claim membership
        </AppLinkButton>
        <AppLinkButton
          href={`/communities/${record.id}/proposals`}
          tone="primary"
        >
          View community proposals
        </AppLinkButton>
        <AppLinkButton
          href={`/community?community=${record.id}`}
          tone="secondary"
        >
          Membership actions
        </AppLinkButton>
      </div>

      <DeploymentExport community={community} />

      <section
        aria-labelledby="contracts-title"
        className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      >
        <h2 id="contracts-title" className="font-semibold text-slate-100">
          Deployed contracts
        </h2>
        <dl className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
          <ContractAddress
            label="NFT contract"
            record={record}
            contractId={record.nftContract}
            onCopy={copyAddress}
          />
          <ContractAddress
            label="Governor contract"
            record={record}
            contractId={record.governorContract}
            onCopy={copyAddress}
          />
          <ContractDirectory record={record} optionalOnly />
        </dl>
      </section>

      <SettingsHistory key={record.id} id={record.id} />

      <section
        aria-labelledby="governance-title"
        className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      >
        <h2 id="governance-title" className="font-semibold text-slate-100">
          Governance configuration
        </h2>
        {governance.unavailableFields.length > 0 && (
          <LiveStatus className="mt-3 rounded-lg border border-amber-800/70 bg-amber-950/40 p-3 text-sm text-amber-200">
            Some Governor reads failed:{" "}
            {governance.unavailableFields.join(", ")}. Available values remain
            visible.
          </LiveStatus>
        )}
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-slate-500">
              Proposal threshold (NFT votes)
            </dt>
            <dd className="mt-1 text-slate-100">
              {governance.proposalThreshold ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Quorum (NFT votes)</dt>
            <dd className="mt-1 text-slate-100">
              {governance.quorum ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">
              Voting delay (Stellar ledgers)
            </dt>
            <dd className="mt-1 text-slate-100">
              {governance.votingDelay ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">
              Voting period (Stellar ledgers)
            </dt>
            <dd className="mt-1 text-slate-100">
              {governance.votingPeriod ?? "Unavailable"}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-slate-500">
          Ledger durations are authoritative. Wall-clock conversions are only
          estimates.
        </p>
      </section>

      <div className="mt-6" id="share-invite-link">
        <CommunityInviteLinkBuilder
          owner={record.communityOwner}
          communityId={record.id}
          onCopied={() => {
            if (wallet?.address) {
              markOwnerOnboardingShareCompleted(record.id, wallet.address);
            }
          }}
        />
      </div>

      <CommunityMemberRoster nftContractId={record.nftContract} />

      <CreatorAnalyticsPanel
        communityId={record.id}
        owner={record.communityOwner}
        nftContractId={record.nftContract}
        governorContractId={record.governorContract}
        createdAtLedger={record.createdAtLedger}
      />

      <section
        aria-labelledby="registry-title"
        className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      >
        <h2 id="registry-title" className="font-semibold text-slate-100">
          Registry provenance
        </h2>
        <dl className="mt-4 grid min-w-0 gap-4 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-slate-500">Created at ledger</dt>
            <dd className="mt-1 text-slate-200">{record.createdAtLedger}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Creation index</dt>
            <dd className="mt-1 text-slate-200">{record.creationIndex}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Community owner</dt>
            <dd className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
              <span
                title={record.communityOwner}
                className="break-all font-mono text-slate-200"
              >
                {truncateMiddle(record.communityOwner, 10, 8)}
              </span>
              <button
                type="button"
                onClick={() => void copyValue("Community owner", record.communityOwner)}
                className="shrink-0 min-h-9 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                aria-label="Copy Community owner"
              >
                Copy
              </button>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Metadata URI</dt>
            <dd
              title={metadataUri}
              className="mt-1 break-all font-mono text-slate-200"
            >
              {metadataUri}
            </dd>
          </div>
        </dl>
      </section>

      <CommunityOwnershipSettings record={record} refresh={load} />
      <PriceOracleDebugPanel />
    </div>
  );
}
