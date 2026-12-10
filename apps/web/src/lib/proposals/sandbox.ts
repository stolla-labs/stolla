import { xdr } from "@stellar/stellar-sdk";
import type { SignTransaction } from "@stellar/stellar-sdk/contract";
import type { PreSubmitSimulation } from "@/components/PreSubmitSummary";
import { createGovernorClient } from "@/lib/contracts";
import { stroopsToXlm } from "@/lib/fee-utils";
import {
  decodeProposalActions,
  type ProposalActionContext,
  type ProposalActionRecord,
} from "@/lib/proposal-actions/decode";
import { mapTransactionError } from "@/lib/transactionErrors";
import { truncateMiddle } from "@/lib/truncate";

/**
 * Documented sandbox severity rules:
 * - "blocking": Simulation failed, inputs/calldata are malformed, or wallet address is missing. Blocks pre-submit confirm.
 * - "warning": Simulation succeeded, but contains unrecognized actions or an unverified target that merits review. Allows proceed.
 * - "ok": Simulation succeeded and all decoded actions are verified. Allows proceed.
 */
export type SandboxSeverity = "ok" | "warning" | "blocking";

export type ProposalSandboxEffect = {
  summary: string;
  severity: SandboxSeverity;
};

export type ProposalSandboxResult = {
  severity: SandboxSeverity;
  canProceed: boolean;
  effects: ProposalSandboxEffect[];
  feeEstimate: { stroops: string; xlm: string } | null;
  errorMessage: string | null;
  preSubmit: PreSubmitSimulation;
};

export type SandboxSimulateFn = (input: {
  proposer: string;
  governorContractId?: string;
  targets: string[];
  functions: string[];
  args: xdr.ScVal[][];
  description: string;
}) => Promise<{ resourceFee?: bigint | string | number | null }>;

export function describeDecodedSandboxEffects(
  record: ProposalActionRecord,
  context: ProposalActionContext = {},
): {
  effects: ProposalSandboxEffect[];
  severity: SandboxSeverity;
} {
  // Treat signaling-only [proposer] / ["noop"] / [[]] cleanly as non-mutating.
  if (
    record.targets.length === 1 &&
    record.functions[0] === "noop" &&
    (record.args[0]?.length ?? 0) === 0
  ) {
    return {
      severity: "ok",
      effects: [
        {
          summary: "Signaling vote only: records community consensus without on-chain execution.",
          severity: "ok",
        },
      ],
    };
  }

  const decoded = decodeProposalActions(record, context);
  if (decoded.kind === "signaling") {
    return {
      severity: "ok",
      effects: [
        {
          summary: "Signaling vote only: no contract calls will be executed.",
          severity: "ok",
        },
      ],
    };
  }

  if (decoded.kind === "malformed") {
    return {
      severity: "blocking",
      effects: [
        {
          summary: `Malformed proposal calldata: ${decoded.reason}`,
          severity: "blocking",
        },
      ],
    };
  }

  let worst: SandboxSeverity = "ok";
  const effects: ProposalSandboxEffect[] = decoded.actions.map((action) => {
    if (action.kind === "treasury_payment") {
      if (!action.targetVerified) {
        worst = "warning";
        return {
          summary: `Treasury payment (${action.amount.toString()} base units to ${truncateMiddle(
            action.recipient,
            6,
            4,
          )}) targets unverified contract ${truncateMiddle(action.target, 6, 4)}.`,
          severity: "warning",
        };
      }
      return {
        summary: `Treasury transfer: ${action.amount.toString()} base units of ${truncateMiddle(
          action.asset,
          6,
          4,
        )} to ${truncateMiddle(action.recipient, 6, 4)}.`,
        severity: "ok",
      };
    }

    worst = "warning";
    return {
      summary: `Custom contract call ${action.functionName}(${action.argCount} args) on ${truncateMiddle(
        action.target,
        6,
        4,
      )} (${action.reason})`,
      severity: "warning",
    };
  });

  return { severity: worst, effects };
}

const readonlyNoopSignTransaction: SignTransaction = async () => {
  throw new Error("Sandbox simulation must never request a wallet signature.");
};

async function defaultSimulatePropose(input: {
  proposer: string;
  governorContractId?: string;
  targets: string[];
  functions: string[];
  args: xdr.ScVal[][];
  description: string;
}): Promise<{ resourceFee?: bigint | string | number | null }> {
  const client = createGovernorClient({
    publicKey: input.proposer,
    signTransaction: readonlyNoopSignTransaction,
    contractId: input.governorContractId,
  });
  const assembled = await client.propose(
    {
      targets: input.targets,
      functions: input.functions,
      args: input.args,
      description: input.description,
      proposer: input.proposer,
    },
    { simulate: true },
  );
  const sim = (assembled as {
    simulationData?: { transactionData?: { resourceFee?: () => unknown } };
    simulation?: { minResourceFee?: string | number | bigint };
  })?.simulation;
  return {
    resourceFee: sim?.minResourceFee ?? null,
  };
}

export async function runProposalSandbox({
  proposer,
  governorContractId,
  treasuryContractId,
  targets,
  functions,
  args,
  description,
  simulateFn = defaultSimulatePropose,
}: {
  proposer: string | null | undefined;
  governorContractId?: string;
  treasuryContractId?: string | null;
  targets: string[];
  functions: string[];
  args: xdr.ScVal[][];
  description: string;
  simulateFn?: SandboxSimulateFn;
}): Promise<ProposalSandboxResult> {
  if (!proposer?.trim()) {
    const msg = "Connect your wallet to run read-only proposal simulation.";
    return {
      severity: "blocking",
      canProceed: false,
      effects: [],
      feeEstimate: null,
      errorMessage: msg,
      preSubmit: { ok: false, message: msg },
    };
  }

  const decodedEffects = describeDecodedSandboxEffects(
    { targets, functions, args },
    { treasuryContractId },
  );
  if (decodedEffects.severity === "blocking") {
    const msg = decodedEffects.effects[0]?.summary ?? "Proposal calldata is malformed.";
    return {
      severity: "blocking",
      canProceed: false,
      effects: decodedEffects.effects,
      feeEstimate: null,
      errorMessage: msg,
      preSubmit: { ok: false, message: msg },
    };
  }

  try {
    const simResult = await simulateFn({
      proposer: proposer.trim(),
      governorContractId,
      targets,
      functions,
      args,
      description,
    });
    const feeEstimate =
      simResult.resourceFee !== undefined && simResult.resourceFee !== null
        ? {
            stroops: String(simResult.resourceFee),
            xlm: stroopsToXlm(simResult.resourceFee),
          }
        : null;

    const feeLabel = feeEstimate
      ? `${feeEstimate.xlm} XLM (${feeEstimate.stroops} stroops)`
      : undefined;
    const severity = decodedEffects.severity;
    const message =
      severity === "warning"
        ? "Simulation passed with warnings. Review the decoded effects below before confirming."
        : "Simulation passed. Ready to confirm without unexpected errors.";

    return {
      severity,
      canProceed: true,
      effects: decodedEffects.effects,
      feeEstimate,
      errorMessage: null,
      preSubmit: {
        ok: true,
        message,
        fee: feeLabel,
        signers: [proposer.trim()],
      },
    };
  } catch (err: unknown) {
    const mapped = mapTransactionError(err);
    return {
      severity: "blocking",
      canProceed: false,
      effects: decodedEffects.effects,
      feeEstimate: null,
      errorMessage: mapped.message,
      preSubmit: {
        ok: false,
        message: mapped.message,
      },
    };
  }
}
