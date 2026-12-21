"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadWalletProfile, PROFILE_CHANGED_EVENT, walletProfileLabel } from "@/lib/wallet-profile";

export function WalletIdentity({ address, max = 24 }: { address: string; max?: number }) {
  const [label, setLabel] = useState(() => walletProfileLabel(address, null, max));

  useEffect(() => {
    const refresh = () => setLabel(walletProfileLabel(address, loadWalletProfile(address), max));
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
  }, [address, max]);

  return <Link href={`/profile/${encodeURIComponent(address)}`} title={address} className="break-words text-slate-100 hover:text-indigo-300 hover:underline">{label}</Link>;
}
