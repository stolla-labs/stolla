"use client";

import Link from "next/link";
import { useWallet } from "@/context/WalletProvider";
import { useSelfDelegateNudge } from "@/hooks/useSelfDelegateNudge";
import { SelfDelegateCallout } from "./SelfDelegateCallout";

export function CommunityHomeDelegateNudge({
  communityId,
  nftContractId,
}: {
  communityId: string;
  nftContractId: string;
}) {
  const { address } = useWallet();
  const nudge = useSelfDelegateNudge({
    address,
    nftContractId,
  });

  if (!nudge.visible) return null;

  return (
    <div className="mt-5">
      <SelfDelegateCallout
        balance={nudge.balance}
        votes={nudge.votes}
        nftContractId={nftContractId}
        onDismiss={nudge.dismiss}
        onDelegationSuccess={() => void nudge.refresh()}
      />
      <p className="mt-1.5 text-xs text-slate-400">
        Or{" "}
        <Link
          href={`/community?community=${communityId}`}
          className="text-indigo-300 underline underline-offset-2 hover:text-indigo-200"
        >
          open membership &amp; delegation controls
        </Link>{" "}
        to delegate to another community member.
      </p>
    </div>
  );
}
