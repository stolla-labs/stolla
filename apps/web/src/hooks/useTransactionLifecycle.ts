"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mapTransactionError } from "@/lib/transactionErrors";

/**
 * Transaction lifecycle stages for governance actions.
 */
export type TransactionStage =
  | "idle"
  | "simulating"
  | "wallet_approval"
  | "submitting"
  | "confirming"
  | "confirmed"
  | "wallet_rejected"
  | "simulation_failed"
  | "submission_failed"
  | "duplicate_vote";

export type TransactionLifecycleState = {
  stage: TransactionStage;
  /** The vote type the user selected (1=For, 0=Against, 2=Abstain) */
  voteType: number | null;
  /** The reason text the user entered */
  reason: string;
  /** Error message if the transaction failed */
  error: string | null;
  /** Truncated diagnostic for unknown failures; render only in a disclosure. */
  errorDetail: string | null;
  /** Whether the unknown-error diagnostic disclosure should be shown. */
  showErrorDetail: boolean;
  /** Whether the transaction is terminal (confirmed or permanently failed) */
  isTerminal: boolean;
  /** The confirmed submission's transaction hash, when `fn` returned one. */
  transactionHash: string | null;
};

const PENDING_STAGES: TransactionStage[] = [
  "simulating",
  "wallet_approval",
  "submitting",
  "confirming",
];

export function isVoteLifecyclePending(stage: TransactionStage): boolean {
  return PENDING_STAGES.includes(stage);
}

/** May optionally resolve with the submitted transaction's hash, for the post-vote receipt. */
export type VoteTransactionFn = () => Promise<{ hash?: string | null } | void>;

type UseTransactionLifecycleOptions = {
  /** Called when the transaction completes successfully */
  onConfirmed?: () => void | Promise<void>;
};

/**
 * Manages the full lifecycle of a governance transaction.
 *
 * Tracks stages from simulation through wallet approval, submission,
 * and confirmation. Handles wallet rejections, RPC failures, and
 * duplicate vote errors as distinct terminal states.
 */
export function useTransactionLifecycle(options?: UseTransactionLifecycleOptions) {
  const [state, setState] = useState<TransactionLifecycleState>({
    stage: "idle",
    voteType: null,
    reason: "",
    error: null,
    errorDetail: null,
    showErrorDetail: false,
    isTerminal: false,
    transactionHash: null,
  });
  const inFlightRef = useRef(false);
  const onConfirmedRef = useRef(options?.onConfirmed);

  useEffect(() => {
    onConfirmedRef.current = options?.onConfirmed;
  }, [options?.onConfirmed]);

  const reset = useCallback(() => {
    if (inFlightRef.current) return;
    setState({
      stage: "idle",
      voteType: null,
      reason: "",
      error: null,
      errorDetail: null,
      showErrorDetail: false,
      isTerminal: false,
      transactionHash: null,
    });
  }, []);

  const execute = useCallback(
    async (voteType: number | null, reason: string, fn: VoteTransactionFn) => {
      if (inFlightRef.current) {
        return { started: false as const };
      }
      inFlightRef.current = true;

      setState({
        stage: "simulating",
        voteType,
        reason,
        error: null,
        errorDetail: null,
        showErrorDetail: false,
        isTerminal: false,
        transactionHash: null,
      });

      try {
        // Stage: Wallet approval + submission + confirmation
        // signAndSend() handles wallet approval, network submission,
        // and waiting for ledger confirmation
        setState((prev) => ({
          ...prev,
          stage: "wallet_approval",
        }));

        const result = await fn();

        setState((prev) => ({
          ...prev,
          stage: "confirmed",
          isTerminal: true,
          transactionHash: result?.hash ?? null,
        }));

        await onConfirmedRef.current?.();
        return { started: true as const };
      } catch (error: unknown) {
        const mapped = mapTransactionError(error);

        if (mapped.category === "wallet_rejected") {
          setState((prev) => ({
            ...prev,
            stage: "wallet_rejected",
            error: mapped.message,
            errorDetail: mapped.diagnostic,
            showErrorDetail: mapped.showDetail,
            isTerminal: true,
          }));
          return { started: true as const };
        }

        if (mapped.category === "already_voted") {
          setState((prev) => ({
            ...prev,
            stage: "duplicate_vote",
            error: mapped.message,
            errorDetail: mapped.diagnostic,
            showErrorDetail: mapped.showDetail,
            isTerminal: true,
          }));
          return { started: true as const };
        }

        if (mapped.category === "simulation_failed") {
          setState((prev) => ({
            ...prev,
            stage: "simulation_failed",
            error: mapped.message,
            errorDetail: mapped.diagnostic,
            showErrorDetail: mapped.showDetail,
            isTerminal: true,
          }));
          return { started: true as const };
        }

        setState((prev) => ({
          ...prev,
          stage: "submission_failed",
          error: mapped.message,
          errorDetail: mapped.diagnostic,
          showErrorDetail: mapped.showDetail,
          isTerminal: true,
        }));
        return { started: true as const };
      } finally {
        inFlightRef.current = false;
      }
    },
    [],
  );

  return {
    state,
    execute,
    reset,
    isInFlight: isVoteLifecyclePending(state.stage),
  };
}
