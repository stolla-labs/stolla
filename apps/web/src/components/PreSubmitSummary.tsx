"use client";

export interface PreSubmitSimulation {
  ok: boolean;
  message: string;
  fee?: string;
  signers?: string[];
  effects?: string[];
  warning?: string;
}

export function canConfirmPreSubmit(simulation: PreSubmitSimulation | null): boolean {
  return simulation?.ok === true;
}

/**
 * Shared confirm step for mint, propose, and community deploy.
 * Vote and delegate can pass the same simulation result into this panel.
 * Confirm stays disabled when simulation failed, so this panel never opens a wallet.
 */
export function PreSubmitSummary({
  simulation,
  onConfirm,
  confirmDisabled = false,
}: {
  simulation: PreSubmitSimulation | null;
  onConfirm: () => void;
  /** Extra lock (cooldown / in-flight) so Confirm cannot open a second wallet prompt. */
  confirmDisabled?: boolean;
}) {
  const enabled = canConfirmPreSubmit(simulation) && !confirmDisabled;
  return (
    <section aria-label="Pre-submit summary" className="mt-3 max-w-full rounded-lg border border-zinc-800 p-3 text-sm">
      <p>{simulation?.message ?? "Run a simulation before confirming."}</p>
      {simulation?.fee ? <p>Estimated fee {simulation.fee}</p> : null}
      {simulation?.signers?.length ? <p>Required signers: {simulation.signers.join(", ")}</p> : null}
      {simulation?.effects?.length ? (
        <div className="mt-2">
          <p>Expected effects if the proposal passes:</p>
          <ol className="list-inside list-decimal">
            {simulation.effects.map((effect, index) => <li key={index}>{effect}</li>)}
          </ol>
        </div>
      ) : null}
      {simulation?.warning ? <p role="alert" className="mt-2 text-amber-300">{simulation.warning}</p> : null}
      <button
        type="button"
        disabled={!enabled}
        onClick={() => {
          if (!enabled) return;
          onConfirm();
        }}
      >
        Confirm
      </button>
    </section>
  );
}
