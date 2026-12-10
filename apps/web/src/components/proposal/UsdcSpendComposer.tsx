"use client";

import {
  formatTreasurySpendSummary,
  getSpendAssetOptions,
  validateTreasurySpendDraft,
  type TreasurySpendDraftInput,
} from "@/lib/treasury/spendDraft";
import { stellarNetwork } from "@/lib/stellar";

export type ComposerActionMode = "signaling" | "treasury_spend";

export function UsdcSpendComposer({
  mode,
  onModeChange,
  draft,
  onDraftChange,
  showValidation,
}: {
  mode: ComposerActionMode;
  onModeChange: (mode: ComposerActionMode) => void;
  draft: TreasurySpendDraftInput;
  onDraftChange: (next: TreasurySpendDraftInput) => void;
  showValidation: boolean;
}) {
  const assetOptions = getSpendAssetOptions(stellarNetwork);
  const validation = validateTreasurySpendDraft(draft);
  const hasErrors = Object.keys(validation.errors).length > 0;
  const previewText =
    !hasErrors && validation.normalizedAmount
      ? formatTreasurySpendSummary({
          normalizedAmount: validation.normalizedAmount,
          assetSymbol: draft.assetSymbol,
          recipient: draft.recipient,
          memo: draft.memo,
        })
      : null;

  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-[#0b0f19]/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-200">Proposal action mode</p>
        <div role="group" aria-label="Proposal action mode" className="flex gap-2">
          <button
            type="button"
            aria-pressed={mode === "signaling"}
            onClick={() => onModeChange("signaling")}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
              mode === "signaling"
                ? "border-indigo-500 bg-indigo-950/60 text-indigo-200"
                : "border-slate-700 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Signaling (no action)
          </button>
          <button
            type="button"
            aria-pressed={mode === "treasury_spend"}
            onClick={() => onModeChange("treasury_spend")}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
              mode === "treasury_spend"
                ? "border-indigo-500 bg-indigo-950/60 text-indigo-200"
                : "border-slate-700 text-slate-300 hover:bg-slate-800"
            }`}
          >
            Spend USDC
          </button>
        </div>
      </div>

      {mode === "treasury_spend" && (
        <div className="mt-4 grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="spend-asset-select"
                className="block text-xs font-medium text-slate-300"
              >
                Asset
              </label>
              <select
                id="spend-asset-select"
                value={draft.assetSymbol}
                onChange={(e) => {
                  const chosen = assetOptions.find((a) => a.symbol === e.target.value);
                  onDraftChange({
                    ...draft,
                    assetSymbol: e.target.value,
                    assetContractId: chosen?.contractId || draft.assetContractId,
                    decimals: chosen?.decimals ?? 7,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
              >
                {assetOptions.map((opt) => (
                  <option key={opt.id} value={opt.symbol}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="spend-amount-input"
                className="block text-xs font-medium text-slate-300"
              >
                Amount ({draft.assetSymbol})
              </label>
              <input
                id="spend-amount-input"
                type="text"
                inputMode="decimal"
                value={draft.amount}
                onChange={(e) =>
                  onDraftChange({ ...draft, amount: e.target.value })
                }
                placeholder="250.5"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-sm text-slate-100"
              />
              {showValidation && validation.errors.amount && (
                <p role="alert" className="mt-1 text-xs text-rose-300">
                  {validation.errors.amount}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="spend-treasury-contract"
              className="block text-xs font-medium text-slate-300"
            >
              Treasury contract ID (C...)
            </label>
            <input
              id="spend-treasury-contract"
              value={draft.treasuryContractId}
              onChange={(e) =>
                onDraftChange({ ...draft, treasuryContractId: e.target.value })
              }
              placeholder="C..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-xs text-slate-100"
            />
            {showValidation && validation.errors.treasuryContractId && (
              <p role="alert" className="mt-1 text-xs text-rose-300">
                {validation.errors.treasuryContractId}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="spend-asset-contract"
              className="block text-xs font-medium text-slate-300"
            >
              Asset SAC contract ID (C...)
            </label>
            <input
              id="spend-asset-contract"
              value={draft.assetContractId}
              onChange={(e) =>
                onDraftChange({ ...draft, assetContractId: e.target.value })
              }
              placeholder="C..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-xs text-slate-100"
            />
            {showValidation && validation.errors.assetContractId && (
              <p role="alert" className="mt-1 text-xs text-rose-300">
                {validation.errors.assetContractId}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="spend-recipient-input"
              className="block text-xs font-medium text-slate-300"
            >
              Recipient address (G... or C...)
            </label>
            <input
              id="spend-recipient-input"
              value={draft.recipient}
              onChange={(e) =>
                onDraftChange({ ...draft, recipient: e.target.value })
              }
              placeholder="G..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 font-mono text-xs text-slate-100"
            />
            {showValidation && validation.errors.recipient && (
              <p role="alert" className="mt-1 text-xs text-rose-300">
                {validation.errors.recipient}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="spend-memo-input"
              className="block text-xs font-medium text-slate-300"
            >
              Reference memo <span className="text-slate-500">(optional, max 64 bytes)</span>
            </label>
            <input
              id="spend-memo-input"
              value={draft.memo}
              onChange={(e) =>
                onDraftChange({ ...draft, memo: e.target.value })
              }
              placeholder="Q3 working group grant"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
            />
            {showValidation && validation.errors.memo && (
              <p role="alert" className="mt-1 text-xs text-rose-300">
                {validation.errors.memo}
              </p>
            )}
          </div>

          {validation.warnings.map((warning) => (
            <p
              key={warning}
              role="status"
              className="rounded border border-amber-700/50 bg-amber-950/30 p-2 text-xs text-amber-200"
            >
              {warning}
            </p>
          ))}

          {previewText && (
            <div
              role="status"
              className="rounded-lg border border-emerald-700/50 bg-emerald-950/25 p-3 text-xs text-emerald-100"
            >
              <p className="font-semibold text-emerald-200">Action preview</p>
              <p className="mt-1">{previewText}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
