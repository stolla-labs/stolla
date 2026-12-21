"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { useWallet } from "@/context/WalletProvider";
import { AppButton } from "@/components/ui/AppButton";
import { communityLogoUrls } from "@/lib/community/ipfsGateways";
import {
  emptyWalletProfile,
  loadWalletProfile,
  MAX_AVATAR_URI,
  MAX_BIO,
  MAX_DISPLAY_NAME,
  PROFILE_CHANGED_EVENT,
  saveWalletProfile,
  type WalletProfile,
  walletProfileLabel,
} from "@/lib/wallet-profile";

export function WalletProfileView({ address }: { address: string | null }) {
  const wallet = useWallet();
  const [profile, setProfile] = useState<WalletProfile | null>(null);
  const [draft, setDraft] = useState<WalletProfile>(emptyWalletProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canEdit = Boolean(address && wallet.address === address);

  useEffect(() => {
    const refresh = () => {
      const loaded = address ? loadWalletProfile(address) : null;
      setProfile(loaded);
      setDraft(loaded ?? emptyWalletProfile);
    };
    const onChanged = (event: Event) => {
      if ((event as CustomEvent<string>).detail === address) refresh();
    };
    const timeout = window.setTimeout(refresh, 0);
    window.addEventListener(PROFILE_CHANGED_EVENT, onChanged);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(PROFILE_CHANGED_EVENT, onChanged);
      window.removeEventListener("storage", refresh);
    };
  }, [address]);

  async function save(next: WalletProfile) {
    if (!address || !canEdit || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveWalletProfile(address, next, wallet.signMessage);
      setProfile(saved);
      setDraft(saved);
      setNotice("Profile saved on this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  if (!address) return <div className="mx-auto max-w-2xl px-4 py-10"><h1 className="text-2xl font-bold text-slate-100">Your profile</h1><p className="mt-4 text-slate-300">Connect your wallet to edit your profile.</p><AppButton tone="primary" className="mt-4" onClick={() => void wallet.connect()}>Connect wallet</AppButton></div>;
  if (!StrKey.isValidEd25519PublicKey(address)) return <div className="mx-auto max-w-2xl px-4 py-10" role="alert">Invalid Stellar address.</div>;

  return <div className="mx-auto max-w-2xl px-4 py-10">
    <h1 className="text-2xl font-bold text-slate-100">{canEdit ? "Your profile" : "Wallet profile"}</h1>
    <p className="mt-2 break-all font-mono text-sm text-slate-400">{address}</p>
    <section className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-5" aria-label="Public profile">
      <div className="flex items-center gap-4">
        {profile?.avatarUri && <>
          {/* User-selected HTTPS hosts are intentionally loaded directly. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={communityLogoUrls(profile.avatarUri)[0]} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" />
        </>}
        <div><h2 className="break-words text-lg font-semibold text-slate-100">{walletProfileLabel(address, profile, 40)}</h2><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-300">{profile?.bio || "No bio set."}</p></div>
      </div>
    </section>
    <p className="mt-3 text-xs text-slate-400">Profiles are signed by their wallet and stored on this device. Other devices show the address unless a signed profile is available there.</p>
    {canEdit ? <form className="mt-6 space-y-4" onSubmit={(event) => { event.preventDefault(); void save(draft); }}>
      <div><label htmlFor="profile-name" className="block text-sm text-slate-200">Display name</label><input id="profile-name" value={draft.displayName} maxLength={MAX_DISPLAY_NAME} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] p-3 text-slate-100" /></div>
      <div><label htmlFor="profile-bio" className="block text-sm text-slate-200">Short bio</label><textarea id="profile-bio" value={draft.bio} maxLength={MAX_BIO} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] p-3 text-slate-100" rows={3} /></div>
      <div><label htmlFor="profile-avatar" className="block text-sm text-slate-200">Avatar HTTPS or IPFS URI (optional)</label><input id="profile-avatar" value={draft.avatarUri} maxLength={MAX_AVATAR_URI} onChange={(event) => setDraft({ ...draft, avatarUri: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] p-3 text-slate-100" /></div>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      <div className="flex gap-3"><AppButton tone="primary" type="submit" disabled={busy}>{busy ? "Waiting for wallet…" : "Save profile"}</AppButton><AppButton tone="secondary" type="button" onClick={() => void save(emptyWalletProfile)} disabled={busy}>Clear profile</AppButton></div>
      <Link href={`/profile/${encodeURIComponent(address)}`} className="inline-block text-sm text-indigo-300 underline">View public profile</Link>
    </form> : wallet.address ? <Link href="/me" className="mt-5 inline-block text-sm text-indigo-300 underline">Edit your profile</Link> : null}
  </div>;
}
