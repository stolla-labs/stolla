"use client";

import { useWallet } from "@/context/WalletProvider";
import { WalletProfileView } from "@/components/profile/WalletProfileView";

export default function MePage() {
  const { address } = useWallet();
  return <WalletProfileView key={address ?? "disconnected"} address={address} />;
}
