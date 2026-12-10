import { StrKey } from "@stellar/stellar-sdk";

export type BulkCsvRowStatus = "pending" | "running" | "succeeded" | "failed";

export interface BulkCsvValidRow {
  rowNumber: number;
  address: string;
  label?: string;
}

export interface BulkCsvInvalidRow {
  rowNumber: number;
  raw: string;
  addressCandidate: string;
  error: string;
}

export interface ParsedBulkCsvResult {
  hasHeader: boolean;
  validRows: BulkCsvValidRow[];
  invalidRows: BulkCsvInvalidRow[];
  totalDataRows: number;
}

export interface BulkCsvExecutionRow extends BulkCsvValidRow {
  status: BulkCsvRowStatus;
  error?: string;
  attempts: number;
}

const HEADER_NAMES = new Set([
  "address",
  "wallet",
  "wallet_address",
  "public_key",
  "publickey",
  "account",
  "recipient",
]);

function splitCsvLine(line: string): { ok: true; cells: string[] } | { ok: false; error: string } {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  if (inQuotes) {
    return { ok: false, error: "Malformed CSV row: unclosed quote." };
  }

  cells.push(current.trim());
  return { ok: true, cells };
}

/**
 * Parse CSV wallet lines without aborting valid rows when earlier or later rows
 * fail validation. Supports an optional header row (`address`, `wallet`, etc.).
 */
export function parseBulkWalletCsv(raw: string): ParsedBulkCsvResult {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const validRows: BulkCsvValidRow[] = [];
  const invalidRows: BulkCsvInvalidRow[] = [];
  const seenAddresses = new Set<string>();

  let hasHeader = false;
  let totalDataRows = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;

    const rowNumber = index + 1;
    const split = splitCsvLine(line);
    if (!split.ok) {
      totalDataRows += 1;
      invalidRows.push({
        rowNumber,
        raw: line,
        addressCandidate: "",
        error: split.error,
      });
      continue;
    }

    const firstCell = split.cells[0] ?? "";
    const secondCell = split.cells[1] ?? "";

    if (
      totalDataRows === 0 &&
      !hasHeader &&
      HEADER_NAMES.has(firstCell.toLowerCase())
    ) {
      hasHeader = true;
      continue;
    }

    totalDataRows += 1;

    if (!firstCell) {
      invalidRows.push({
        rowNumber,
        raw: line,
        addressCandidate: "",
        error: "Missing wallet address in first column.",
      });
      continue;
    }

    if (!StrKey.isValidEd25519PublicKey(firstCell)) {
      invalidRows.push({
        rowNumber,
        raw: line,
        addressCandidate: firstCell,
        error: `Invalid Stellar public key: ${firstCell}`,
      });
      continue;
    }

    if (seenAddresses.has(firstCell)) {
      invalidRows.push({
        rowNumber,
        raw: line,
        addressCandidate: firstCell,
        error: `Duplicate address already listed in CSV: ${firstCell}`,
      });
      continue;
    }

    seenAddresses.add(firstCell);
    validRows.push({
      rowNumber,
      address: firstCell,
      label: secondCell || undefined,
    });
  }

  return {
    hasHeader,
    validRows,
    invalidRows,
    totalDataRows,
  };
}

export function createInitialExecutionRows(
  validRows: BulkCsvValidRow[],
  alreadySucceeded?: ReadonlySet<string>,
): BulkCsvExecutionRow[] {
  return validRows.map((row) => ({
    ...row,
    status: alreadySucceeded?.has(row.address) ? "succeeded" : "pending",
    attempts: alreadySucceeded?.has(row.address) ? 1 : 0,
  }));
}

export interface RunBulkCsvOptions {
  dryRun?: boolean;
  targetRowNumbers?: ReadonlySet<number>;
  onProgress?: (rows: BulkCsvExecutionRow[]) => void;
}

/**
 * Execute pending or failed rows sequentially while never re-running rows
 * that already have status `succeeded`. In `dryRun` mode, returns without
 * invoking `executeOne`.
 */
export async function runBulkCsvRows(
  rows: BulkCsvExecutionRow[],
  executeOne: (address: string) => Promise<void>,
  options: RunBulkCsvOptions = {},
): Promise<BulkCsvExecutionRow[]> {
  const next = rows.map((row) => ({ ...row }));
  if (options.dryRun) {
    return next;
  }

  for (let i = 0; i < next.length; i += 1) {
    const current = next[i];
    if (current.status === "succeeded") {
      continue;
    }
    if (options.targetRowNumbers && !options.targetRowNumbers.has(current.rowNumber)) {
      continue;
    }

    next[i] = { ...current, status: "running", error: undefined };
    options.onProgress?.(next.map((r) => ({ ...r })));

    try {
      await executeOne(current.address);
      next[i] = {
        ...next[i],
        status: "succeeded",
        error: undefined,
        attempts: current.attempts + 1,
      };
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim().length > 0
          ? err.message
          : "Operation failed";
      next[i] = {
        ...next[i],
        status: "failed",
        error: message,
        attempts: current.attempts + 1,
      };
    }

    options.onProgress?.(next.map((r) => ({ ...r })));
  }

  return next;
}
