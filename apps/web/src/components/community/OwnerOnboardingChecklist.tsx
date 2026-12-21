"use client";

import { useEffect, useMemo, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { useOptionalWallet } from "@/context/WalletProvider";
import {
  EMPTY_OWNER_ONBOARDING_PROGRESS,
  OWNER_ONBOARDING_SHARE_EVENT,
  buildOwnerOnboardingSteps,
  dismissOwnerOnboarding,
  isCommunityOwner,
  readOwnerOnboardingState,
  type OwnerOnboardingProgress,
} from "@/lib/community/ownerOnboarding";
import { detectOwnerOnboardingProgress } from "@/lib/community/ownerOnboardingDetect";

export type OwnerOnboardingChecklistProps = {
  communityId: string;
  communityOwner: string;
  nftContract: string;
  governorContract: string;
  /** Optional override so tests can assert auto-check without live RPC. */
  progress?: OwnerOnboardingProgress;
};

export function OwnerOnboardingChecklist({
  communityId,
  communityOwner,
  nftContract,
  governorContract,
  progress: progressOverride,
}: OwnerOnboardingChecklistProps) {
  const wallet = useOptionalWallet();
  const address = wallet?.address ?? null;
  const isOwner = isCommunityOwner(address, communityOwner);
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [detected, setDetected] = useState<OwnerOnboardingProgress>(
    EMPTY_OWNER_ONBOARDING_PROGRESS,
  );

  const steps = useMemo(
    () => buildOwnerOnboardingSteps(communityId),
    [communityId],
  );

  useEffect(() => {
    if (!isOwner || !address) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setReady(false);
      setDismissed(false);
      return;
    }
    const stored = readOwnerOnboardingState(communityId, address);
    setDismissed(stored.dismissed);
    setReady(true);
  }, [address, communityId, isOwner]);

  useEffect(() => {
    if (!isOwner || !address || dismissed || progressOverride) return;
    let cancelled = false;
    void detectOwnerOnboardingProgress({
      communityId,
      walletAddress: address,
      nftContract,
      governorContract,
    }).then((next) => {
      if (!cancelled) setDetected(next);
    });
    return () => {
      cancelled = true;
    };
  }, [
    address,
    communityId,
    dismissed,
    governorContract,
    isOwner,
    nftContract,
    progressOverride,
  ]);

  useEffect(() => {
    if (!isOwner || !address) return;
    const onShare = (event: Event) => {
      const detail = (event as CustomEvent<{ communityId?: string; walletAddress?: string }>)
        .detail;
      if (detail?.communityId !== communityId || detail?.walletAddress !== address) {
        return;
      }
      setDetected((current) => ({ ...current, shareLink: true }));
    };
    window.addEventListener(OWNER_ONBOARDING_SHARE_EVENT, onShare);
    return () => window.removeEventListener(OWNER_ONBOARDING_SHARE_EVENT, onShare);
  }, [address, communityId, isOwner]);

  if (!isOwner || !ready || dismissed) return null;

  const progress = progressOverride ?? detected;
  const completedCount = steps.filter((step) => progress[step.id]).length;

  function handleDismiss() {
    if (!address) return;
    dismissOwnerOnboarding(communityId, address);
    setDismissed(true);
  }

  return (
    <section
      aria-labelledby="owner-onboarding-title"
      className="mt-6 rounded-xl border border-indigo-800/70 bg-indigo-950/30 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="owner-onboarding-title" className="font-semibold text-indigo-100">
            Owner onboarding checklist
          </h2>
          <p className="mt-1 text-sm text-indigo-200">
            Finish these first-run steps for this community. {completedCount} of{" "}
            {steps.length} complete.
          </p>
        </div>
        <AppButton
          type="button"
          tone="secondary"
          onClick={handleDismiss}
          aria-label="Dismiss owner onboarding checklist"
        >
          Dismiss
        </AppButton>
      </div>
      <ol className="mt-4 space-y-3">
        {steps.map((step) => {
          const done = progress[step.id];
          return (
            <li
              key={step.id}
              className="rounded-lg border border-indigo-900/80 bg-[#0b0f19]/60 p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-100">
                    <span className="sr-only">{done ? "Completed: " : "Incomplete: "}</span>
                    {done ? "✓ " : ""}
                    {step.title}
                  </p>
                  <p className="mt-1 text-sm text-slate-400">{step.description}</p>
                </div>
                <AppLinkButton href={step.href} tone="secondary" size="sm">
                  {step.actionLabel}
                </AppLinkButton>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-indigo-300/80">
        You can restore this checklist from community settings, or by clearing
        this site&apos;s local data.
      </p>
    </section>
  );
}
