import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildAlertPayload,
  collectPrivilegedEvents,
  eventsFromStore,
  runWorker,
} from "./privileged-action-alerts.mjs";

const fixturesDir = fileURLToPath(new URL("./fixtures", import.meta.url));
const fixturePath = path.join(fixturesDir, "privileged-action-events.json");
const storePath = path.join(fixturesDir, "privileged-action-store.json");
const indexPath = path.join(fixturesDir, "proposal-index-with-privileged.json");
const emptyIndexPath = fileURLToPath(
  new URL("../apps/web/public/proposal-index.json", import.meta.url),
);
const scriptPath = fileURLToPath(new URL("./privileged-action-alerts.mjs", import.meta.url));

const temps = [];

after(async () => {
  await Promise.all(temps.map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), "privileged-alerts-"));
  temps.push(dir);
  return dir;
}

function capture() {
  const stdout = [];
  const stderr = [];
  return {
    stdout,
    stderr,
    log: (line) => stdout.push(String(line)),
    error: (line) => stderr.push(String(line)),
  };
}

function parseAlerts(lines) {
  return lines
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

test("fixture privileged events produce alert payloads and skip unrelated events", async () => {
  const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
  const events = await collectPrivilegedEvents(eventsFromStore(fixture));
  assert.deepEqual(
    events.map((event) => event.name),
    ["action_queued", "action_executed", "action_cancelled", "treasury_payment"],
  );

  const queued = buildAlertPayload(events[0], "fixture");
  assert.equal(queued.schemaVersion, 1);
  assert.equal(queued.kind, "privileged_action");
  assert.equal(queued.event, "action_queued");
  assert.equal(queued.severity, "warning");
  assert.equal(queued.fields.actionId, "11".repeat(32));
  assert.equal(queued.fields.proposalId, "22".repeat(32));
  assert.equal(queued.fields.earliestLedger, 35760);

  const spend = buildAlertPayload(events[3], "fixture");
  assert.equal(spend.event, "treasury_payment");
  assert.equal(spend.severity, "critical");
  assert.equal(spend.fields.amount, "15000000");
  assert.equal(spend.fields.reference, "11".repeat(32));
});

test("missing webhook config fails soft with log-only mode", async () => {
  const output = capture();
  const result = await runWorker(["--fixture", fixturePath], {
    env: {},
    log: output.log,
    error: output.error,
    fetchImpl: () => {
      throw new Error("webhook must not be called");
    },
  });

  assert.equal(result.code, 0);
  assert.equal(result.alerts.length, 4);
  const alerts = parseAlerts(output.stdout);
  assert.equal(alerts.length, 4);
  assert.equal(alerts[0].event, "action_queued");
  assert.match(output.stderr.join("\n"), /log-only: PRIVILEGED_ALERT_WEBHOOK_URL is not set/);
});

test("file sink writes one JSONL alert per privileged event", async () => {
  const dir = await tempDir();
  const filePath = path.join(dir, "alerts.jsonl");
  const output = capture();
  await runWorker(["--fixture", fixturePath], {
    env: { PRIVILEGED_ALERT_FILE: filePath },
    log: output.log,
    error: output.error,
  });
  const lines = (await readFile(filePath, "utf8")).trim().split("\n");
  assert.equal(lines.length, 4);
  assert.equal(JSON.parse(lines[1]).event, "action_executed");
});

test("webhook sink posts each alert payload", async () => {
  const received = [];
  const server = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      received.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      response.writeHead(204);
      response.end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const output = capture();
    const result = await runWorker(["--fixture", fixturePath], {
      env: { PRIVILEGED_ALERT_WEBHOOK_URL: `http://127.0.0.1:${port}/alerts` },
      log: output.log,
      error: output.error,
    });
    assert.equal(result.code, 0);
    assert.equal(received.length, 4);
    assert.equal(received[2].event, "action_cancelled");
    assert.equal(received[2].fields.reasonHash, "66".repeat(32));
    assert.doesNotMatch(output.stderr.join("\n"), /log-only/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test("privileged event store and #344 proposal-index snapshot both ingest", async () => {
  const storeOutput = capture();
  const storeResult = await runWorker(["--store", storePath], {
    env: {},
    log: storeOutput.log,
    error: storeOutput.error,
  });
  assert.equal(storeResult.alerts.length, 2);
  assert.equal(storeResult.alerts[1].event, "treasury_payment");

  const indexOutput = capture();
  const indexResult = await runWorker(["--store", indexPath], {
    env: {},
    log: indexOutput.log,
    error: indexOutput.error,
  });
  assert.equal(indexResult.alerts.length, 1);
  assert.equal(indexResult.alerts[0].event, "action_queued");
  assert.equal(indexResult.alerts[0].ingestSource, "store");

  const emptyOutput = capture();
  const emptyResult = await runWorker(["--store", emptyIndexPath], {
    env: {},
    log: emptyOutput.log,
    error: emptyOutput.error,
  });
  assert.equal(emptyResult.code, 0);
  assert.equal(emptyResult.alerts.length, 0);
  assert.match(emptyOutput.stderr.join("\n"), /no privileged Timelock or Treasury events/);
});

test("RPC poll decodes contract topics into alert payloads", async () => {
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.method, "getEvents");
    return {
      ok: true,
      json: async () => ({
        jsonrpc: "2.0",
        id: 1,
        result: {
          events: [
            {
              id: "rpc-queued",
              contractId: "CTIMELOCKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
              ledger: 1200,
              txHash: "aa11queued",
              topic: ["action_queued", "11".repeat(32), "22".repeat(32)],
              value: {
                governor: "CGOVERNORAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
                queued_ledger: 1200,
                earliest_ledger: 35760,
                expiry_ledger: 156720,
                batch_hash: "33".repeat(32),
              },
            },
            {
              id: "rpc-spend",
              contractId: "CTREASURYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
              ledger: 36000,
              txHash: "bb22executed",
              topic: [
                "treasury_payment",
                "CASSETAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
                "GRECIPIENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
              ],
              value: { amount: "15000000", reference: "11".repeat(32) },
            },
          ],
        },
      }),
    };
  };

  const output = capture();
  const result = await runWorker(
    [
      "--rpc",
      "--rpc-url",
      "http://127.0.0.1:9/rpc",
      "--start-ledger",
      "1000",
      "--timelock",
      "CTIMELOCKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "--treasury",
      "CTREASURYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    ],
    { env: {}, log: output.log, error: output.error, fetchImpl },
  );

  assert.equal(result.code, 0);
  assert.equal(result.alerts.length, 2);
  assert.equal(result.alerts[0].event, "action_queued");
  assert.equal(result.alerts[0].fields.batchHash, "33".repeat(32));
  assert.equal(result.alerts[1].event, "treasury_payment");
  assert.equal(result.alerts[1].fields.recipient, "GRECIPIENTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
});

test("CLI fixture run exits 0 in log-only mode", async () => {
  const child = spawn(process.execPath, [scriptPath, "--fixture", fixturePath], {
    env: { ...process.env, PRIVILEGED_ALERT_WEBHOOK_URL: "", PRIVILEGED_ALERT_FILE: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const code = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(code, 0);
  const alerts = stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(alerts.length, 4);
  assert.equal(alerts[3].event, "treasury_payment");
  assert.match(stderr, /log-only/);
});
