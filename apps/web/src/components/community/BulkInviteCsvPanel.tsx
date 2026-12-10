"use client";

import { useMemo, useRef, useState } from "react";
import {
  createInitialExecutionRows,
  parseBulkWalletCsv,
  runBulkCsvRows,
  type BulkCsvExecutionRow,
  type ParsedBulkCsvResult,
} from "@/lib/community/bulk-invite-csv";

export interface BulkInviteCsvPanelProps {
  disabled: boolean;
  onExecuteOne: (address: string) => Promise<void>;
  actionLabel?: string;
}

export function BulkInviteCsvPanel({
  disabled,
  onExecuteOne,
  actionLabel = "Run valid rows",
}: BulkInviteCsvPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState("");
  const [dryRunMode, setDryRunMode] = useState(true);
  const [parsed, setParsed] = useState<ParsedBulkCsvResult | null>(null);
  const [rows, setRows] = useState<BulkCsvExecutionRow[]>([]);
  const [succeededSet, setSucceededSet] = useState<Set<string>>(() => new Set());
  const [running, setRunning] = useState(false);
  const [dryRunNotice, setDryRunNotice] = useState<string | null>(null);

  const summary = useMemo(() => {
    const succeeded = rows.filter((r) => r.status === "succeeded").length;
    const failed = rows.filter((r) => r.status === "failed").length;
    const pending = rows.filter((r) => r.status === "pending" || r.status === "running").length;
    return { succeeded, failed, pending };
  }, [rows]);

  function applyParsedCsv(nextText: string) {
    const result = parseBulkWalletCsv(nextText);
    setParsed(result);
    setRows(createInitialExecutionRows(result.validRows, succeededSet));
    setDryRunNotice(null);
    return result;
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    applyParsedCsv(text);
  }

  function handleValidateDryRun() {
    const result = applyParsedCsv(csvText);
    setDryRunNotice(
      `Dry run complete: ${result.validRows.length} valid, ${result.invalidRows.length} invalid. Nothing was written on-chain.`,
    );
  }

  async function runRowsWithTracking(
    baseRows: BulkCsvExecutionRow[],
    targetRowNumbers?: ReadonlySet<number>,
  ) {
    setRunning(true);
    setDryRunNotice(null);
    try {
      const finalRows = await runBulkCsvRows(baseRows, onExecuteOne, {
        dryRun: false,
        targetRowNumbers,
        onProgress: (snapshot) => {
          setRows(snapshot);
        },
      });
      setRows(finalRows);
      setSucceededSet((prev) => {
        const next = new Set(prev);
        for (const r of finalRows) {
          if (r.status === "succeeded") next.add(r.address);
        }
        return next;
      });
    } finally {
      setRunning(false);
    }
  }

  async function handleRunValid() {
    const currentParsed = parsed ?? applyParsedCsv(csvText);
    const currentRows =
      rows.length > 0 || currentParsed.validRows.length === 0
        ? rows
        : createInitialExecutionRows(currentParsed.validRows, succeededSet);

    if (dryRunMode) {
      setParsed(currentParsed);
      setRows(currentRows);
      setDryRunNotice(
        `Dry run active: validated ${currentParsed.validRows.length} valid and ${currentParsed.invalidRows.length} invalid row(s). Disable dry run to submit.`,
      );
      return;
    }

    if (currentRows.length === 0) return;
    await runRowsWithTracking(currentRows);
  }

  async function handleRetryFailed() {
    if (dryRunMode || running) return;
    const failedSet = new Set(
      rows.filter((r) => r.status === "failed").map((r) => r.rowNumber),
    );
    if (failedSet.size === 0) return;
    await runRowsWithTracking(rows, failedSet);
  }

  async function handleRetrySingleRow(rowNumber: number) {
    if (dryRunMode || running) return;
    await runRowsWithTracking(rows, new Set([rowNumber]));
  }

  return (
    <section
      aria-label="Bulk CSV cohort import"
      className="mt-4 rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[color:var(--foreground)]">
            Bulk CSV cohort import
          </h3>
          <p className="text-xs text-[color:var(--muted)]">
            Upload or paste CSV lines (`address,note`). Invalid rows are flagged without hiding valid wallets.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-[color:var(--foreground)]">
          <input
            type="checkbox"
            checked={dryRunMode}
            onChange={(e) => setDryRunMode(e.target.checked)}
            disabled={running}
          />
          Dry-run validation mode
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Upload wallet CSV"
          onChange={handleFileChange}
          disabled={running}
          className="text-xs"
        />
      </div>

      <label htmlFor="bulk-csv-input" className="sr-only">
        CSV wallet list
      </label>
      <textarea
        id="bulk-csv-input"
        aria-label="CSV wallet list"
        value={csvText}
        onChange={(e) => {
          setCsvText(e.target.value);
          setParsed(null);
          setRows([]);
          setDryRunNotice(null);
        }}
        placeholder={"address,note\nG...,cohort-1"}
        rows={4}
        disabled={running}
        className="mt-2 w-full rounded-lg border border-[color:var(--border)] bg-transparent p-2 font-mono text-xs"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleValidateDryRun}
          disabled={running || csvText.trim().length === 0}
          className="rounded-lg border border-[color:var(--border)] px-3 py-1.5 text-xs font-medium disabled:opacity-50"
        >
          Validate CSV
        </button>

        <button
          type="button"
          onClick={handleRunValid}
          disabled={
            running ||
            csvText.trim().length === 0 ||
            (!dryRunMode && disabled)
          }
          className="rounded-lg bg-[color:var(--accent)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {dryRunMode ? "Preview dry run" : actionLabel}
        </button>

        {summary.failed > 0 && !dryRunMode && (
          <button
            type="button"
            onClick={handleRetryFailed}
            disabled={running || disabled}
            className="rounded-lg border border-amber-500/60 px-3 py-1.5 text-xs font-medium text-amber-400 disabled:opacity-50"
          >
            Retry failed ({summary.failed})
          </button>
        )}
      </div>

      {dryRunNotice && (
        <p className="mt-2 text-xs text-emerald-400">{dryRunNotice}</p>
      )}

      {parsed && (
        <div className="mt-3 space-y-2 text-xs">
          <div className="flex flex-wrap gap-3 text-[color:var(--muted)]">
            <span>Valid rows: {parsed.validRows.length}</span>
            <span>Invalid rows: {parsed.invalidRows.length}</span>
            {rows.length > 0 && (
              <>
                <span>Succeeded: {summary.succeeded}</span>
                <span>Failed: {summary.failed}</span>
                <span>Pending: {summary.pending}</span>
              </>
            )}
          </div>

          {parsed.invalidRows.length > 0 && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/20 p-2">
              <p className="font-medium text-rose-300">Row validation errors</p>
              <ul className="mt-1 space-y-1 text-rose-200">
                {parsed.invalidRows.map((err) => (
                  <li key={`${err.rowNumber}-${err.error}`}>
                    Row {err.rowNumber}: {err.error}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {rows.length > 0 && (
            <ul className="divide-y divide-[color:var(--border)] rounded-lg border border-[color:var(--border)]">
              {rows.map((row) => (
                <li
                  key={row.address}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                >
                  <div className="min-w-0">
                    <span className="font-mono">{row.address}</span>
                    {row.label && (
                      <span className="ml-2 text-[color:var(--muted)]">
                        ({row.label})
                      </span>
                    )}
                    {row.error && (
                      <p className="text-rose-300">{row.error}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="uppercase tracking-wide text-[10px] text-[color:var(--muted)]">
                      {row.status}
                    </span>
                    {row.status === "failed" && !dryRunMode && (
                      <button
                        type="button"
                        onClick={() => handleRetrySingleRow(row.rowNumber)}
                        disabled={running || disabled}
                        className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[11px]"
                      >
                        Retry row
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
