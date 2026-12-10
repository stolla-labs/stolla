"use client";

import { useState } from "react";
import type { xdr } from "@stellar/stellar-sdk";
import { AppButton } from "@/components/ui/AppButton";
import type { PreSubmitSimulation } from "@/components/PreSubmitSummary";
import {
  runProposalSandbox,
  type ProposalSandboxResult,
  type SandboxSimulateFn,
} from "@/lib/proposals/sandbox";

export function ProposalSimulationSandbox({
  proposer,
  governorContractId,
  treasuryContractId,
  targets,
  functions,
  args,
  description,
  simulateFn,
  onSimulationResult,
}: {
  proposer: string | null | undefined;
  governorContractId?: string;
  treasuryContractId?: string | null;
  targets: string[];
  functions: string[];
  args: xdr.ScVal[][];
  description: string;
  simulateFn?: SandboxSimulateFn;
  onSimulationResult?: (simulation: PreSubmitSimulation | null) => void;
}) {
  const [simulating, setSimulating] = useState(false);
  const [result, setResult] = useState<ProposalSandboxResult | null>(null);

  async function handleSimulate() {
    if (simulating) return;
    setSimulating(true);
    try {
      const next = await runProposalSandbox({
        proposer,
        governorContractId,
        treasuryContractId,
        targets,
        functions,
        args,
        description,
        simulateFn,
      });
      setResult(next);
      onSimulationResult?.(next.preSubmit);
    } finally {
      setSimulating(false);
    }
  }

  return (
    <section
      aria-label="Proposal simulation sandbox"
      className="mt-4 rounded-lg border border-slate-800 bg-[#0b0f19]/70 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">
            Simulation sandbox
          </h3>
          <p className="text-xs text-slate-400">
            Runs a read-only dry run without opening your wallet to verify calldata and fee estimates.
          </p>
        </div>
        <AppButton
          type="button"
          tone="secondary"
          disabled={simulating}
          onClick={() => void handleSimulate()}
        >
          {simulating ? "Simulating…" : "Simulate proposal"}
        </AppButton>
      </div>

      {result && (
        <div className="mt-3 space-y-2 text-xs">
          {result.errorMessage && (
            <p
              role="alert"
              className="rounded border border-rose-800/70 bg-rose-950/30 p-2.5 text-rose-200"
            >
              {result.errorMessage}
            </p>
          )}
          {result.effects.length > 0 && (
            <div className="rounded border border-slate-800 bg-[#151b2b] p-3">
              <p className="font-medium uppercase tracking-wide text-slate-400">
                Decoded effects
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-200">
                {result.effects.map((effect, idx) => (
                  <li
                    key={idx}
                    className={
                      effect.severity === "warning"
                        ? "text-amber-200"
                        : effect.severity === "blocking"
                          ? "text-rose-200"
                          : "text-slate-200"
                    }
                  >
                    {effect.summary}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.feeEstimate && (
            <p className="text-slate-300">
              Estimated resource fee:{" "}
              <span className="font-mono text-indigo-300">
                {result.feeEstimate.xlm} XLM
              </span>{" "}
              ({result.feeEstimate.stroops} stroops)
            </p>
          )}
        </div>
      )}
    </section>
  );
}
