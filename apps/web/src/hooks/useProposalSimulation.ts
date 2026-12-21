"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Api } from "@stellar/stellar-sdk/rpc";
import { createGovernorClient } from "@/lib/contracts";
import { stroopsToXlm } from "@/lib/fee-utils";
import { mapTransactionError } from "@/lib/transactionErrors";
import { decodeProposalActions, type ProposalActionRecord } from "@/lib/proposal-actions/decode";
import type { PreSubmitSimulation } from "@/components/PreSubmitSummary";

type Transaction = Awaited<ReturnType<ReturnType<typeof createGovernorClient>["propose"]>>;
type State = {
  key: string;
  summary: PreSubmitSimulation;
  transaction?: Transaction;
  loading: boolean;
};

/** A successful preview is usable only for the exact draft, Governor and wallet. */
export function useProposalSimulation(key: string) {
  const [state, setState] = useState<State | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    requestId.current += 1;
    // A changed wallet, Governor or draft invalidates a prepared transaction.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(null);
  }, [key]);

  const invalidate = useCallback(() => {
    requestId.current += 1;
    setState(null);
  }, []);

  const simulate = useCallback(async ({
    address,
    contractId,
    description,
    signTransaction,
    actions,
  }: {
    address: string;
    contractId?: string;
    description: string;
    signTransaction: Parameters<typeof createGovernorClient>[0]["signTransaction"];
    actions: ProposalActionRecord;
  }) => {
    const id = ++requestId.current;
    setState({ key, summary: { ok: false, message: "Simulating proposal…" }, loading: true });
    try {
      const decoded = decodeProposalActions(actions, { proposerAddress: address });
      if (decoded.kind === "malformed") throw new Error(`Proposal actions are malformed: ${decoded.reason}`);

      // Building the assembled transaction simulates via RPC. Neither sign nor
      // send is called until the user confirms the preview.
      const transaction = await createGovernorClient({ publicKey: address, signTransaction, contractId })
        .propose({ ...actions, description, proposer: address });
      const result = transaction.simulation;
      if (!result || !Api.isSimulationSuccess(result) || Api.isSimulationRestore(result)) {
        throw new Error("Proposal simulation did not return a usable result.");
      }
      const effects = decoded.kind === "signaling"
        ? ["Signaling vote only. Passing this proposal moves no funds; the action is a placeholder noop."]
        : decoded.actions.map((action) => action.kind === "treasury_payment"
          ? `Treasury payment of ${action.amount} raw units of ${action.asset} to ${action.recipient}.`
          : `Unrecognized call to ${action.functionName} on ${action.target} (${action.argCount} arguments). ${action.reason}`);
      const warning = decoded.kind === "actions" && decoded.actions.some((action) => action.kind === "unrecognized")
        ? "Warning: One or more calls could not be decoded. Review the target and arguments before confirming."
        : undefined;
      if (id === requestId.current) {
        setState({
          key,
          summary: {
            ok: true,
            message: "Simulation succeeded. Review the expected effects before confirming.",
            fee: `${stroopsToXlm(result.minResourceFee)} XLM (resource fee)`,
            effects,
            warning,
          },
          transaction,
          loading: false,
        });
      }
      return true;
    } catch (error) {
      if (id === requestId.current) {
        setState({ key, summary: { ok: false, message: mapTransactionError(error, "governor_propose").message }, loading: false });
      }
      return false;
    }
  }, [key]);

  const current = state?.key === key ? state : null;
  return {
    simulation: current?.summary ?? null,
    transaction: current?.transaction ?? null,
    isSimulating: current?.loading ?? false,
    simulate,
    invalidate,
  };
}
