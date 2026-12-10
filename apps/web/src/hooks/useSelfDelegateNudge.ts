"use client";

import { useCallback, useEffect, useState } from "react";
import { createReadOnlyNftClient } from "@/lib/contracts";
import {
  isPositiveBalance,
  isZeroVotingPower,
} from "@/components/community/SelfDelegateCallout";

export type SelfDelegateConditionInput = {
  connected: boolean;
  balance: number | bigint | null | undefined;
  votes: string | number | bigint | null | undefined;
  dismissed: boolean;
};

/** Pure condition matrix determining whether the self-delegate nudge is visible. */
export function shouldShowSelfDelegateNudge({
  connected,
  balance,
  votes,
  dismissed,
}: SelfDelegateConditionInput): boolean {
  if (!connected) return false;
  if (dismissed) return false;
  return isPositiveBalance(balance) && isZeroVotingPower(votes);
}

export function useSelfDelegateNudge({
  address,
  nftContractId,
  balance: suppliedBalance,
  votes: suppliedVotes,
}: {
  address: string | null | undefined;
  nftContractId: string | null | undefined;
  balance?: number | bigint | null;
  votes?: string | number | bigint | null;
}) {
  const [fetchedBalance, setFetchedBalance] = useState<number | bigint | null>(null);
  const [fetchedVotes, setFetchedVotes] = useState<bigint | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const usesSupplied =
    suppliedBalance !== undefined && suppliedVotes !== undefined;

  const refresh = useCallback(async () => {
    if (usesSupplied || !address || !nftContractId) return;
    try {
      const client = createReadOnlyNftClient(nftContractId);
      const [balRes, votesRes] = await Promise.all([
        client.balance({ account: address }),
        client.get_votes({ account: address }),
      ]);
      setFetchedBalance(balRes.result ?? 0);
      setFetchedVotes(BigInt(votesRes.result ?? 0));
    } catch {
      setFetchedBalance(null);
      setFetchedVotes(null);
    }
  }, [address, nftContractId, usesSupplied]);

  useEffect(() => {
    if (usesSupplied || !address || !nftContractId) return;
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [address, nftContractId, refresh, usesSupplied]);

  const effectiveBalance = usesSupplied ? suppliedBalance : fetchedBalance;
  const effectiveVotes = usesSupplied ? suppliedVotes : fetchedVotes;

  const dismiss = useCallback(() => {
    setDismissed(true);
  }, []);

  const retrigger = useCallback(() => {
    setDismissed(false);
    if (!usesSupplied) {
      void refresh();
    }
  }, [refresh, usesSupplied]);

  const visible = shouldShowSelfDelegateNudge({
    connected: Boolean(address),
    balance: effectiveBalance,
    votes: effectiveVotes,
    dismissed,
  });

  return {
    visible,
    balance: effectiveBalance,
    votes: effectiveVotes,
    dismiss,
    retrigger,
    refresh,
  };
}
