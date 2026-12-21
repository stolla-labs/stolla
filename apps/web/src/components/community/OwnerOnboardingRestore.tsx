"use client";

import { useEffect, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { useWallet } from "@/context/WalletProvider";
import {
  isCommunityOwner,
  readOwnerOnboardingState,
  restoreOwnerOnboarding,
} from "@/lib/community/ownerOnboarding";

export type OwnerOnboardingRestoreProps = {
  communityId: string;
  communityOwner: string;
};

/**
 * Settings control that reverses a dismissed owner checklist for the
 * connected owner wallet. Non-owners never see this control.
 */
export function OwnerOnboardingRestore({
  communityId,
  communityOwner,
}: OwnerOnboardingRestoreProps) {
  const { address } = useWallet();
  const isOwner = isCommunityOwner(address, communityOwner);
  const [dismissed, setDismissed] = useState(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!isOwner || !address) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDismissed(false);
      setRestored(false);
      return;
    }
    setDismissed(readOwnerOnboardingState(communityId, address).dismissed);
    setRestored(false);
  }, [address, communityId, isOwner]);

  if (!isOwner) return null;

  function handleRestore() {
    if (!address) return;
    restoreOwnerOnboarding(communityId, address);
    setDismissed(false);
    setRestored(true);
  }

  return (
    <section
      aria-labelledby="owner-onboarding-restore-title"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-4"
    >
      <h2 id="owner-onboarding-restore-title" className="font-semibold text-slate-100">
        Owner onboarding checklist
      </h2>
      <p className="mt-2 text-sm text-slate-400">
        Dismissal is stored on this device for this community and wallet. Restore
        the checklist here, or clear local site data to reset it.
      </p>
      {dismissed ? (
        <AppButton type="button" tone="secondary" className="mt-3" onClick={handleRestore}>
          Show onboarding checklist
        </AppButton>
      ) : (
        <p className="mt-3 text-sm text-slate-300">
          {restored
            ? "Checklist restored. Open the community page to continue."
            : "The checklist is visible on the community page until you dismiss it."}
        </p>
      )}
    </section>
  );
}
