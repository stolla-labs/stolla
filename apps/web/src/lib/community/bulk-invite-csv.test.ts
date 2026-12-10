import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  createInitialExecutionRows,
  parseBulkWalletCsv,
  runBulkCsvRows,
} from "./bulk-invite-csv";

const addr1 = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const addr2 = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2));
const addr3 = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));

describe("parseBulkWalletCsv", () => {
  it("reports invalid rows without blocking valid rows in the same CSV", () => {
    const csv = [
      "address,note",
      `${addr1},winner`,
      "bad-address,broken",
      `${addr2},"team, quoted"`,
      '"unclosed-quote',
      `${addr1},duplicate`,
    ].join("\n");

    const parsed = parseBulkWalletCsv(csv);

    expect(parsed.hasHeader).toBe(true);
    expect(parsed.validRows).toEqual([
      { rowNumber: 2, address: addr1, label: "winner" },
      { rowNumber: 4, address: addr2, label: "team, quoted" },
    ]);
    expect(parsed.invalidRows).toHaveLength(3);
    expect(parsed.invalidRows[0]).toMatchObject({ rowNumber: 3 });
    expect(parsed.invalidRows[1]).toMatchObject({
      rowNumber: 5,
      error: "Malformed CSV row: unclosed quote.",
    });
    expect(parsed.invalidRows[2]).toMatchObject({ rowNumber: 6 });
  });

  it("treats non-header invalid first line as a data row error", () => {
    const parsed = parseBulkWalletCsv(`not-a-header\n${addr3}`);
    expect(parsed.hasHeader).toBe(false);
    expect(parsed.validRows).toEqual([{ rowNumber: 2, address: addr3, label: undefined }]);
    expect(parsed.invalidRows).toHaveLength(1);
    expect(parsed.invalidRows[0].rowNumber).toBe(1);
  });
});

describe("runBulkCsvRows", () => {
  it("writes nothing in dry-run mode", async () => {
    const rows = createInitialExecutionRows([
      { rowNumber: 1, address: addr1 },
      { rowNumber: 2, address: addr2 },
    ]);
    const executeOne = vi.fn(async () => {});

    const result = await runBulkCsvRows(rows, executeOne, { dryRun: true });

    expect(executeOne).not.toHaveBeenCalled();
    expect(result.every((r) => r.status === "pending" && r.attempts === 0)).toBe(true);
  });

  it("retries failed rows without duplicating already-succeeded rows", async () => {
    const rows = createInitialExecutionRows([
      { rowNumber: 1, address: addr1 },
      { rowNumber: 2, address: addr2 },
      { rowNumber: 3, address: addr3 },
    ]);

    let failSecond = true;
    const calls: string[] = [];
    const executeOne = async (address: string) => {
      calls.push(address);
      if (address === addr2 && failSecond) {
        throw new Error("rpc timeout");
      }
    };

    const firstPass = await runBulkCsvRows(rows, executeOne);
    expect(calls).toEqual([addr1, addr2, addr3]);
    expect(firstPass.map((r) => r.status)).toEqual(["succeeded", "failed", "succeeded"]);
    expect(firstPass[1].error).toBe("rpc timeout");

    failSecond = false;
    calls.length = 0;

    const retryPass = await runBulkCsvRows(firstPass, executeOne);
    expect(calls).toEqual([addr2]);
    expect(retryPass.map((r) => r.status)).toEqual(["succeeded", "succeeded", "succeeded"]);
  });
});
