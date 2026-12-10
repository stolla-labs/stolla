"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { SelfDelegateCallout } from "@/components/community/SelfDelegateCallout";
import { useWallet } from "@/context/WalletProvider";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import {
  evaluateClaimEligibility,
  readClaimCampaign,
  recordClaimForWallet,
  type CommunityClaimCampaign,
} from "@/lib/community/claimCampaign";
import type { Community } from "@/lib/community/types";
import { createNftClient, createReadOnlyNftClient } from "@/lib/contracts";
import { mapTransactionError } from "@/lib/transactionErrors";
import { truncateMiddle } from "@/lib/truncate";

export function CommunityClaimContent({
  communityId,
  campaignOverride,
  executeMint,
}: {
  communityId: string;
  campaignOverride?: CommunityClaimCampaign | null;
  executeMint?: (input: {
    nftContractId: string;
    recipient: string;
  }) => Promise<void>;
}) {
  const registry = useCommunityRegistry();
  const { address, connect, isConnecting, signTransaction } = useWallet();
  const [community, setCommunity] = useState<Community | null>(null);
  const [campaign, setCampaign] = useState<CommunityClaimCampaign | null>(() =>
    campaignOverride !== undefined
      ? campaignOverride
      : readClaimCampaign(communityId),
  );
  const [balance, setBalance] = useState<number>(0);
  const [votes, setVotes] = useState<bigint>(BigInt(0));
  const [claiming, setClaiming] = useState(false);
  const [claimSuccess, setClaimSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await registry.get(communityId);
    if (res.status !== "found") return;
    setCommunity(res.community);
    if (address) {
      try {
        const nft = createReadOnlyNftClient(res.community.record.nftContract);
        const [balRes, voteRes] = await Promise.all([
          nft.balance({ account: address }),
          nft.get_votes({ account: address }),
        ]);
        setBalance(Number(balRes.result ?? 0));
        setVotes(BigInt(voteRes.result ?? 0));
      } catch {
        // Keep defaults cleanly if RPC is unavailable during check.
      }
    }
  }, [address, communityId, registry]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const activeCampaign = campaignOverride !== undefined ? campaignOverride : campaign;
  const eligibility = evaluateClaimEligibility({
    campaign: activeCampaign,
    walletAddress: address,
    currentBalance: balance,
  });

  async function handleClaim() {
    if (!address || !community || eligibility.status !== "eligible" || claiming) {
      return;
    }
    setClaiming(true);
    setError(null);
    try {
      if (executeMint) {
        await executeMint({
          nftContractId: community.record.nftContract,
          recipient: address,
        });
      } else {
        const client = createNftClient({
          publicKey: address,
          signTransaction,
          contractId: community.record.nftContract,
        });
        const tx = await client.mint({
          to: address,
          token_uri: community.record.metadataUri,
        });
        await tx.signAndSend();
      }
      const updated = recordClaimForWallet(communityId, address);
      if (updated) setCampaign(updated);
      setBalance((prev) => Math.max(1, prev + 1));
      setClaimSuccess(true);
    } catch (err: unknown) {
      setError(mapTransactionError(err).message);
    } finally {
      setClaiming(false);
    }
  }

  const name =
    community?.metadata?.name ?? `Community ${truncateMiddle(communityId, 8, 6)}`;

  return (
    <div className="mx-auto w-full min-w-0 max-w-2xl px-4 py-10">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-400">
        <Link href="/communities" className="hover:text-indigo-300">
          Communities
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href={`/communities/${communityId}`} className="hover:text-indigo-300">
          {name}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Claim</span>
      </nav>

      <h1 className="mt-4 text-2xl font-bold text-slate-100">
        Claim {name} membership
      </h1>
      <p className="mt-1 text-sm text-slate-400">
        Self-mint a governance membership NFT according to this community&apos;s claim campaign policy.
      </p>

      <section className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5">
        {activeCampaign && (
          <dl className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#0b0f19] p-3 text-xs">
            <div>
              <dt className="text-slate-500">Policy mode</dt>
              <dd className="mt-0.5 font-medium capitalize text-slate-200">
                {activeCampaign.mode}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Remaining supply</dt>
              <dd className="mt-0.5 font-mono font-medium text-slate-200">
                {"remainingSupply" in eligibility ? eligibility.remainingSupply : 0} /{" "}
                {activeCampaign.supplyCap}
              </dd>
            </div>
          </dl>
        )}

        {eligibility.status === "disconnected" && (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">{eligibility.reason}</p>
            <AppButton
              type="button"
              tone="primary"
              disabled={isConnecting}
              onClick={() => void connect()}
            >
              {isConnecting ? "Connecting…" : "Connect wallet"}
            </AppButton>
          </div>
        )}

        {eligibility.status !== "eligible" &&
          eligibility.status !== "disconnected" && (
            <div role="status" className="rounded-lg border border-slate-700 bg-[#0b0f19] p-4">
              <p className="text-sm font-medium text-slate-200">
                {eligibility.reason}
              </p>
              <div className="mt-3">
                <AppLinkButton href={`/communities/${communityId}`} tone="secondary">
                  Back to community
                </AppLinkButton>
              </div>
            </div>
          )}

        {eligibility.status === "eligible" && (
          <div className="space-y-3">
            <p className="text-sm text-emerald-300">
              Your wallet is eligible to claim 1 membership NFT.
            </p>
            <AppButton
              type="button"
              tone="primary"
              disabled={claiming || !community}
              onClick={() => void handleClaim()}
            >
              {claiming ? "Claiming NFT…" : "Claim membership NFT"}
            </AppButton>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-rose-300">
            {error}
          </p>
        )}

        {claimSuccess && (
          <div className="mt-4 space-y-3">
            <p role="status" className="text-sm font-medium text-emerald-300">
              Membership NFT claimed successfully! Activate your voting power below.
            </p>
            {community && (
              <SelfDelegateCallout
                balance={balance}
                votes={votes}
                nftContractId={community.record.nftContract}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
