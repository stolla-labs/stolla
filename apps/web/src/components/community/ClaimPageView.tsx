"use client";

import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { useWallet } from "@/context/WalletProvider";
import { createReadOnlyNftClient } from "@/lib/contracts";
import { useRegistryCommunity } from "@/lib/community/useRegistryCommunity";
import type { Community, CommunityRegistry } from "@/lib/community/types";
import { buildAllowlist, claimDenial, createClaimClient, getClaimLedger, loadAllowlist, parseAllowlist, sameRoot, type ClaimCampaign } from "@/lib/community/claim";
import { createIpfsPinClient } from "@/lib/ipfs/pin";
import { validateMintTokenUri } from "@/lib/community/mint-token-uri";
import { communityWriteBlockReason } from "@/lib/community/communityActivity";
import { mainnetWritesBlocked, MainnetWriteGate } from "@/components/MainnetWriteGate";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { CommunityNotFound } from "./CommunityNotFound";

type ClaimState = { campaign: ClaimCampaign | null; owner: string | null; alreadyClaimed: boolean; proof: Uint8Array[] | null; ledger: number; allowlistError: string | null };

export function ClaimPageView({ communityId, registry }: { communityId: string; registry?: CommunityRegistry }) {
  const resolution = useRegistryCommunity(communityId, registry);
  if (resolution.status === "loading") return <p className="p-6 text-slate-300">Loading community…</p>;
  if (resolution.status === "error") return <p role="alert" className="p-6 text-rose-300">{resolution.error}</p>;
  if (resolution.result.status !== "found") return <CommunityNotFound communityId={communityId} />;
  return <ClaimPanel community={resolution.result.community} />;
}

export function ClaimPanel({ community }: { community: Community }) {
  const { address, connect, signTransaction } = useWallet();
  const [state, setState] = useState<ClaimState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openClaim, setOpenClaim] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [cap, setCap] = useState("");
  const [tokenUri, setTokenUri] = useState("");
  const nftId = community.record.nftContract;

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [claimClient, ownerResult, ledgerResult] = await Promise.all([
        createClaimClient(nftId),
        createReadOnlyNftClient(nftId).get_owner(),
        getClaimLedger(),
      ]);
      const campaign = (await claimClient.get_claim_campaign()).result;
      let alreadyClaimed = false;
      let proof: Uint8Array[] | null = campaign?.root ? null : [];
      let allowlistError: string | null = null;
      if (address && campaign) {
        alreadyClaimed = (await claimClient.has_claimed({ account: address })).result;
        if (campaign.root && !alreadyClaimed && campaign.active && campaign.claimed < campaign.cap) {
          try {
            const addresses = await loadAllowlist(campaign.allowlist_uri);
            const built = await buildAllowlist(addresses, address);
            if (!sameRoot(built.root, campaign.root)) throw new Error("The published allowlist does not match the signed campaign root.");
            proof = built.proof;
          } catch (error) {
            allowlistError = error instanceof Error ? error.message : "The allowlist could not be verified.";
          }
        }
      }
      setState({ campaign, owner: ownerResult.result ?? null, alreadyClaimed, proof, ledger: ledgerResult, allowlistError });
    } catch {
      setLoadError("Claim information is unavailable. This NFT contract may need a claim-enabled upgrade.");
    } finally {
      setLoading(false);
    }
  }, [address, nftId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const campaign = state?.campaign ?? null;
  const blocked = communityWriteBlockReason(community.activity);
  const denial = state ? claimDenial(campaign, state.alreadyClaimed, !campaign?.root || state.proof !== null, state.ledger) : null;
  const owner = Boolean(address && state?.owner === address);
  const expired = Boolean(campaign && state && state.ledger >= campaign.ends_at_ledger);
  const remaining = campaign ? Math.max(0, campaign.cap - campaign.claimed) : 0;

  async function claim() {
    if (!address || !state || denial || blocked || mainnetWritesBlocked() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const client = await createClaimClient(nftId, { publicKey: address, signTransaction });
      const transaction = await client.claim({ account: address, proof: state.proof ?? [] });
      await transaction.signAndSend();
      setSuccess(true);
      await refresh();
    } catch {
      // A campaign can change between the eligibility read and submission.
      await refresh();
      setNotice("The claim could not be confirmed. Check the updated campaign status and try again.");
    } finally { setBusy(false); }
  }

  async function configure() {
    if (!address || !owner || busy || mainnetWritesBlocked()) return;
    const count = Number(cap);
    if (!Number.isSafeInteger(count) || count < 1 || count > 100_000) {
      setNotice("Enter a claim cap between 1 and 100,000."); return;
    }
    const uriError = validateMintTokenUri(tokenUri);
    if (uriError) { setNotice(uriError); return; }
    if (!openClaim && !file) { setNotice("Upload a CSV or JSON allowlist, or enable open claim."); return; }
    setBusy(true);
    setNotice(null);
    try {
      let root: Uint8Array | null = null;
      let allowlist_uri = "";
      if (!openClaim && file) {
        if (file.size > 500_000) throw new Error("The allowlist file must be smaller than 500 KB.");
        const addresses = parseAllowlist(await file.text());
        if (count > addresses.length) throw new Error("The cap cannot exceed the number of allowlisted wallets.");
        root = (await buildAllowlist(addresses)).root;
        const pinned = await createIpfsPinClient().pinJson(new TextEncoder().encode(JSON.stringify(addresses)), "claim-allowlist.json");
        allowlist_uri = pinned.uri;
      }
      const client = await createClaimClient(nftId, { publicKey: address, signTransaction });
      const transaction = await client.configure_claim({ root, allowlist_uri, token_uri: tokenUri.trim(), cap: count });
      await transaction.signAndSend();
      setNotice("Claim campaign published. Share this page with members.");
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The campaign could not be published.");
    } finally { setBusy(false); }
  }

  async function toggleActive() {
    if (!address || !owner || !campaign || busy || mainnetWritesBlocked()) return;
    setBusy(true);
    setNotice(null);
    try {
      const client = await createClaimClient(nftId, { publicKey: address, signTransaction });
      const transaction = await client.set_claim_active({ active: !campaign.active });
      await transaction.signAndSend();
      await refresh();
    } catch { setNotice("The campaign status could not be changed. Try again."); }
    finally { setBusy(false); }
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) { setFile(event.target.files?.[0] ?? null); }

  return <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
    <AppLinkButton href={`/communities/${community.record.id}`} tone="secondary">Back to {community.metadata?.name ?? "community"}</AppLinkButton>
    <header><h1 className="mt-5 text-2xl font-bold text-slate-100">Claim membership</h1>
      <p className="mt-2 text-slate-400">{community.metadata?.name ?? "Community"} members can mint directly from their own wallets.</p></header>
    <section className="rounded-xl border border-slate-800 bg-[#151b2b] p-5">
      <h2 className="font-semibold text-slate-100">Campaign</h2>
      {loading ? <p role="status" className="mt-3 text-slate-400">Checking claim eligibility…</p> : loadError ? <p role="alert" className="mt-3 text-rose-300">{loadError}</p> : <>
        <p className="mt-3 text-sm text-slate-300">Remaining supply: {remaining} of {campaign?.cap ?? 0}</p>
        {campaign && <p className="mt-1 text-sm text-slate-400">{campaign.root ? "Allowlist claim" : "Open claim"} · Campaign #{campaign.id}</p>}
        {!address ? <AppButton className="mt-4" onClick={() => void connect()}>Connect wallet to check eligibility</AppButton> : null}
        {address && state?.allowlistError ? <p role="alert" className="mt-3 text-amber-300">{state.allowlistError}</p> : null}
        {address && !success && !state?.allowlistError && (blocked || denial) ? <p role="status" className="mt-3 text-amber-300">{blocked ?? denial}</p> : null}
        {address && !success && <AppButton className="mt-4" disabled={busy || Boolean(denial || blocked || state?.allowlistError) || mainnetWritesBlocked()} onClick={() => void claim()}>{busy ? "Claiming…" : "Mint my membership NFT"}</AppButton>}
        {success && <div role="status" className="mt-4 text-emerald-300"><p>Membership NFT claimed successfully.</p><AppLinkButton className="mt-3" href={`/community?community=${encodeURIComponent(community.record.id)}#self-delegate`} tone="success">Self-delegate to activate voting power</AppLinkButton></div>}
        <MainnetWriteGate />
      </>}
    </section>
    {owner && !loadError && <section className="rounded-xl border border-slate-800 bg-[#151b2b] p-5">
      <h2 className="font-semibold text-slate-100">Owner campaign settings</h2>
      <p className="mt-2 text-sm text-slate-400">Publishing replaces the current campaign. Each campaign lasts 30 days; each wallet may claim once during it. All claim NFTs share one metadata URI.</p>
      {campaign && (expired ? <p className="mt-4 text-sm text-amber-300">This campaign has expired. Publish a new campaign to continue claims.</p> : <AppButton tone="secondary" className="mt-4" disabled={busy || mainnetWritesBlocked()} onClick={() => void toggleActive()}>{campaign.active ? "Pause campaign" : "Resume campaign"}</AppButton>)}
      <label className="mt-5 block text-sm text-slate-300"><input type="checkbox" checked={openClaim} onChange={(event) => setOpenClaim(event.target.checked)} className="mr-2" />Open claim while supply remains</label>
      {!openClaim && <label className="mt-4 block text-sm text-slate-300">Allowlist CSV or JSON<input type="file" accept=".csv,.json,text/csv,application/json" onChange={chooseFile} className="mt-2 block w-full text-sm" /></label>}
      <label className="mt-4 block text-sm text-slate-300">Claim cap<input type="number" min="1" max="100000" value={cap} onChange={(event) => setCap(event.target.value)} className="mt-2 block w-full rounded-lg border border-slate-700 bg-[#0b0f19] p-2 text-slate-100" /></label>
      <label className="mt-4 block text-sm text-slate-300">Membership token metadata URI<input type="url" value={tokenUri} onChange={(event) => setTokenUri(event.target.value)} placeholder="ipfs://..." className="mt-2 block w-full rounded-lg border border-slate-700 bg-[#0b0f19] p-2 text-slate-100" /></label>
      <AppButton className="mt-4" disabled={busy || mainnetWritesBlocked()} onClick={() => void configure()}>{busy ? "Publishing…" : "Publish claim campaign"}</AppButton>
    </section>}
    {notice && <p role="status" className="rounded-lg border border-slate-700 p-3 text-sm text-slate-200">{notice}</p>}
  </div>;
}
