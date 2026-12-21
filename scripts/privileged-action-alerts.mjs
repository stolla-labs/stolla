#!/usr/bin/env node
/**
 * Minimal privileged-action alert worker.
 *
 * Reads fixture events, a JSON indexer store (#344 snapshot or a privileged
 * event store), or a one-shot Soroban RPC poll, then emits one alert payload
 * per Timelock queue/execute/cancel or Treasury spend. Missing webhook config
 * falls back to log-only mode.
 */

import { appendFile, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const ALERT_SCHEMA_VERSION = 1;
export const ALERT_KIND = "privileged_action";

export const PRIVILEGED_EVENTS = {
  action_queued: {
    source: "timelock",
    severity: "warning",
    summary: "Timelock action queued",
  },
  action_executed: {
    source: "timelock",
    severity: "critical",
    summary: "Timelock action executed",
  },
  action_cancelled: {
    source: "timelock",
    severity: "warning",
    summary: "Timelock action cancelled",
  },
  treasury_payment: {
    source: "treasury",
    severity: "critical",
    summary: "Treasury spend",
  },
};

const EVENT_ALIASES = {
  actionqueued: "action_queued",
  action_queued: "action_queued",
  ActionQueued: "action_queued",
  actionexecuted: "action_executed",
  action_executed: "action_executed",
  ActionExecuted: "action_executed",
  actioncancelled: "action_cancelled",
  action_cancelled: "action_cancelled",
  ActionCancelled: "action_cancelled",
  treasurypayment: "treasury_payment",
  treasury_payment: "treasury_payment",
  TreasuryPayment: "treasury_payment",
};

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";

const usage = `Usage: node scripts/privileged-action-alerts.mjs [options]

Sources (pick one):
  --fixture PATH              Decoded privileged events JSON
  --store PATH                JSON store: privileged events, or a #344 proposal-index snapshot
  --rpc                       Poll Soroban RPC once for Timelock and Treasury contracts

Options:
  --write-store PATH          Persist ingested privileged events as a JSON store
  --timelock ID               CommunityTimelock contract id (or PRIVILEGED_ALERT_TIMELOCK_CONTRACT_ID)
  --treasury ID               CommunityTreasury contract id (or PRIVILEGED_ALERT_TREASURY_CONTRACT_ID)
  --rpc-url URL               Default: PRIVILEGED_ALERT_RPC_URL or public testnet RPC
  --start-ledger N            RPC lower bound (or PRIVILEGED_ALERT_START_LEDGER)
  -h, --help                  Show this help

Environment:
  PRIVILEGED_ALERT_WEBHOOK_URL   Optional HTTPS webhook. Unset means log-only.
  PRIVILEGED_ALERT_FILE          Optional JSONL file sink.
`;

export function canonicalEventName(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  return EVENT_ALIASES[value] ?? EVENT_ALIASES[value.replaceAll("-", "_")] ?? null;
}

function asString(value) {
  if (value == null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    return String(value);
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return Buffer.from(value).toString("hex");
  }
  if (typeof value === "object") {
    if (typeof value.toString === "function") {
      const text = value.toString();
      if (text && text !== "[object Object]") return text;
    }
  }
  return null;
}

function asHex(value) {
  const text = asString(value);
  if (!text) return null;
  if (/^[0-9a-fA-F]+$/.test(text) && text.length % 2 === 0) return text.toLowerCase();
  return text;
}

function asLedger(value) {
  const number = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 0) return null;
  return number;
}

function pick(object, keys) {
  for (const key of keys) {
    if (object[key] !== undefined && object[key] !== null) return object[key];
  }
  return undefined;
}

function flattenEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const fields = raw.fields && typeof raw.fields === "object" ? raw.fields : {};
  const value = raw.value && typeof raw.value === "object" && !Array.isArray(raw.value) ? raw.value : {};
  return { ...value, ...fields, ...raw };
}

export function normalizePrivilegedEvent(raw) {
  const event = flattenEvent(raw);
  if (!event) return null;
  const name = canonicalEventName(
    pick(event, ["name", "event", "kind", "type"]) ??
      (Array.isArray(event.topic) ? topicName(event.topic[0]) : null),
  );
  if (!name) return null;

  const ledger = asLedger(
    pick(event, ["ledger", "queuedLedger", "queued_ledger", "executionLedger", "execution_ledger"]),
  );
  const normalized = {
    name,
    contractId: asString(pick(event, ["contractId", "contract_id"])),
    ledger,
    txHash: asString(pick(event, ["txHash", "tx_hash"])),
    sourceEventId: asString(pick(event, ["sourceEventId", "source_event_id", "id"])),
    actionId: asHex(pick(event, ["actionId", "action_id"])),
    proposalId: asHex(pick(event, ["proposalId", "proposal_id"])),
    governor: asString(pick(event, ["governor"])),
    queuedLedger: asLedger(pick(event, ["queuedLedger", "queued_ledger"])),
    earliestLedger: asLedger(pick(event, ["earliestLedger", "earliest_ledger", "eta"])),
    expiryLedger: asLedger(pick(event, ["expiryLedger", "expiry_ledger"])),
    batchHash: asHex(pick(event, ["batchHash", "batch_hash", "actionDigest", "action_digest"])),
    executor: asString(pick(event, ["executor"])),
    executionLedger: asLedger(pick(event, ["executionLedger", "execution_ledger"])),
    guardian: asString(pick(event, ["guardian"])),
    cancellationLedger: asLedger(pick(event, ["cancellationLedger", "cancellation_ledger"])),
    reasonHash: asHex(pick(event, ["reasonHash", "reason_hash"])),
    asset: asString(pick(event, ["asset"])),
    recipient: asString(pick(event, ["recipient"])),
    amount: asString(pick(event, ["amount"])),
    reference: asHex(pick(event, ["reference"])),
  };

  if (normalized.ledger == null) {
    normalized.ledger =
      normalized.queuedLedger ?? normalized.executionLedger ?? normalized.cancellationLedger;
  }
  return normalized;
}

function topicName(topic) {
  if (typeof topic === "string") return topic;
  if (topic && typeof topic === "object") {
    return asString(topic.symbol ?? topic.sym ?? topic.value ?? topic);
  }
  return asString(topic);
}

export function alertFields(event) {
  if (event.name === "action_queued") {
    return {
      actionId: event.actionId,
      proposalId: event.proposalId,
      governor: event.governor,
      queuedLedger: event.queuedLedger ?? event.ledger,
      earliestLedger: event.earliestLedger,
      expiryLedger: event.expiryLedger,
      batchHash: event.batchHash,
    };
  }
  if (event.name === "action_executed") {
    return {
      actionId: event.actionId,
      proposalId: event.proposalId,
      executor: event.executor,
      executionLedger: event.executionLedger ?? event.ledger,
      batchHash: event.batchHash,
    };
  }
  if (event.name === "action_cancelled") {
    return {
      actionId: event.actionId,
      proposalId: event.proposalId,
      guardian: event.guardian,
      cancellationLedger: event.cancellationLedger ?? event.ledger,
      reasonHash: event.reasonHash,
    };
  }
  return {
    asset: event.asset,
    recipient: event.recipient,
    amount: event.amount,
    reference: event.reference,
  };
}

export function buildAlertPayload(event, source) {
  const meta = PRIVILEGED_EVENTS[event.name];
  return {
    schemaVersion: ALERT_SCHEMA_VERSION,
    kind: ALERT_KIND,
    event: event.name,
    sourceKind: meta.source,
    severity: meta.severity,
    summary: meta.summary,
    ingestSource: source,
    contractId: event.contractId,
    ledger: event.ledger,
    txHash: event.txHash,
    sourceEventId: event.sourceEventId,
    fields: alertFields(event),
  };
}

export function dedupeKey(event) {
  return (
    event.sourceEventId ||
    [
      event.contractId ?? "",
      event.ledger ?? "",
      event.txHash ?? "",
      event.name,
      event.actionId ?? event.reference ?? "",
    ].join("|")
  );
}

export function eventsFromStore(snapshot) {
  if (Array.isArray(snapshot)) return snapshot;
  if (!snapshot || typeof snapshot !== "object") return [];
  if (Array.isArray(snapshot.events)) return snapshot.events;
  if (snapshot.version === 1 && Array.isArray(snapshot.records)) {
    const events = [];
    for (const record of snapshot.records) {
      if (!record || !Array.isArray(record.events)) continue;
      for (const event of record.events) {
        events.push({
          ...event,
          proposalId: event.proposalId ?? record.proposalId,
          governorContractId: record.governorContractId,
        });
      }
    }
    return events;
  }
  return [];
}

function looksLikeXdr(encoded) {
  if (typeof encoded !== "string" || encoded.length < 8) return false;
  if (canonicalEventName(encoded)) return false;
  if (/^[0-9a-fA-F]{64}$/.test(encoded)) return false;
  if (/^[CG][A-Z2-7]{55}$/.test(encoded)) return false;
  return /^[A-Za-z0-9+/]+=*$/.test(encoded);
}

async function decodeScVal(encoded) {
  if (encoded == null) return null;
  if (typeof encoded !== "string") return encoded;
  if (!looksLikeXdr(encoded)) return encoded;
  try {
    const sdk = await import("@stellar/stellar-sdk");
    return sdk.scValToNative(sdk.xdr.ScVal.fromXDR(encoded, "base64"));
  } catch {
    return encoded;
  }
}

async function decodeRpcEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const topics = [];
  for (const topic of raw.topic ?? []) {
    topics.push(await decodeScVal(topic));
  }
  const value = await decodeScVal(raw.value);
  const valueObject =
    value && typeof value === "object" && !Array.isArray(value) ? value : { value };
  const name = canonicalEventName(topicName(topics[0]) ?? raw.name);
  const decoded = {
    ...raw,
    ...valueObject,
    name: name ?? topicName(topics[0]) ?? raw.name,
    topic: topics,
    contractId: asString(raw.contractId ?? raw.contract_id),
    ledger: raw.ledger,
    txHash: raw.txHash ?? raw.tx_hash,
    sourceEventId: raw.id ?? raw.pagingToken,
  };
  if (name === "treasury_payment") {
    decoded.asset = asString(valueObject.asset ?? topics[1]);
    decoded.recipient = asString(valueObject.recipient ?? topics[2]);
  } else {
    decoded.actionId = topics[1] ?? valueObject.action_id ?? valueObject.actionId;
    decoded.proposalId = topics[2] ?? valueObject.proposal_id ?? valueObject.proposalId;
  }
  return normalizePrivilegedEvent(decoded);
}

export async function collectPrivilegedEvents(rawEvents) {
  const seen = new Set();
  const events = [];
  for (const raw of rawEvents) {
    const looksLikeRpc =
      raw && typeof raw === "object" && (Array.isArray(raw.topic) || typeof raw.value === "string");
    const event = looksLikeRpc ? await decodeRpcEvent(raw) : normalizePrivilegedEvent(raw);
    if (!event) continue;
    const key = dedupeKey(event);
    if (seen.has(key)) continue;
    seen.add(key);
    events.push(event);
  }
  return events;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function rpcCall(rpcUrl, method, params, fetchImpl) {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!response.ok) {
    throw new Error(`RPC ${method} failed with HTTP ${response.status}`);
  }
  const body = await response.json();
  if (body.error) {
    throw new Error(`RPC ${method} error: ${body.error.message ?? JSON.stringify(body.error)}`);
  }
  return body.result;
}

export async function pollRpcEvents({ rpcUrl, startLedger, contractIds, fetchImpl = fetch }) {
  const ids = contractIds.filter(Boolean);
  if (ids.length === 0) {
    throw new Error("RPC mode needs a Timelock or Treasury contract id.");
  }
  if (!Number.isSafeInteger(startLedger) || startLedger < 1) {
    throw new Error("RPC mode needs a positive --start-ledger or PRIVILEGED_ALERT_START_LEDGER.");
  }
  const result = await rpcCall(
    rpcUrl,
    "getEvents",
    {
      startLedger,
      filters: [{ type: "contract", contractIds: ids }],
      pagination: { limit: 100 },
    },
    fetchImpl,
  );
  return Array.isArray(result?.events) ? result.events : [];
}

function webhookUrl(env) {
  const value = env.PRIVILEGED_ALERT_WEBHOOK_URL?.trim();
  return value ? value : null;
}

export async function deliverAlert(payload, { env, fetchImpl, log, error, filePath }) {
  const line = JSON.stringify(payload);
  log(line);

  if (filePath) {
    await appendFile(filePath, `${line}\n`, "utf8");
  }

  const url = webhookUrl(env);
  if (!url) {
    error("[privileged-alerts] log-only: PRIVILEGED_ALERT_WEBHOOK_URL is not set");
    return { mode: "log-only", delivered: false };
  }

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: line,
    });
    if (!response.ok) {
      error(`[privileged-alerts] webhook HTTP ${response.status}; kept log-only copy`);
      return { mode: "webhook", delivered: false };
    }
    return { mode: "webhook", delivered: true };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "webhook request failed";
    error(`[privileged-alerts] webhook failed (${message}); kept log-only copy`);
    return { mode: "webhook", delivered: false };
  }
}

export function parseArgs(argv) {
  const options = {
    help: false,
    fixture: null,
    store: null,
    rpc: false,
    writeStore: null,
    timelock: null,
    treasury: null,
    rpcUrl: null,
    startLedger: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "-h" || flag === "--help") {
      options.help = true;
      continue;
    }
    if (flag === "--rpc") {
      options.rpc = true;
      continue;
    }
    const value = argv[++i];
    if (!value || value.startsWith("-")) throw new Error(`Missing value for ${flag}`);
    if (flag === "--fixture") options.fixture = value;
    else if (flag === "--store") options.store = value;
    else if (flag === "--write-store") options.writeStore = value;
    else if (flag === "--timelock") options.timelock = value;
    else if (flag === "--treasury") options.treasury = value;
    else if (flag === "--rpc-url") options.rpcUrl = value;
    else if (flag === "--start-ledger") options.startLedger = Number(value);
    else throw new Error(`Unknown option: ${flag}\n${usage}`);
  }
  return options;
}

function ingestSource(options) {
  if (options.fixture) return "fixture";
  if (options.store) return "store";
  if (options.rpc) return "rpc";
  return null;
}

export async function runWorker(argv, deps = {}) {
  const env = deps.env ?? process.env;
  const log = deps.log ?? console.log;
  const error = deps.error ?? console.error;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const options = parseArgs(argv);

  if (options.help) {
    log(usage);
    return { code: 0, alerts: [] };
  }

  const source = ingestSource(options);
  if (!source) {
    error(usage);
    return { code: 1, alerts: [] };
  }

  let rawEvents = [];
  if (options.fixture) {
    rawEvents = eventsFromStore(await readJson(options.fixture));
  } else if (options.store) {
    rawEvents = eventsFromStore(await readJson(options.store));
  } else {
    rawEvents = await pollRpcEvents({
      rpcUrl: options.rpcUrl ?? env.PRIVILEGED_ALERT_RPC_URL ?? DEFAULT_RPC_URL,
      startLedger:
        options.startLedger ??
        (env.PRIVILEGED_ALERT_START_LEDGER ? Number(env.PRIVILEGED_ALERT_START_LEDGER) : NaN),
      contractIds: [
        options.timelock ?? env.PRIVILEGED_ALERT_TIMELOCK_CONTRACT_ID,
        options.treasury ?? env.PRIVILEGED_ALERT_TREASURY_CONTRACT_ID,
      ],
      fetchImpl,
    });
  }

  const events = await collectPrivilegedEvents(rawEvents);
  const alerts = [];
  const filePath = env.PRIVILEGED_ALERT_FILE?.trim() || null;

  if (events.length === 0) {
    error("[privileged-alerts] no privileged Timelock or Treasury events in this source");
  }

  for (const event of events) {
    const payload = buildAlertPayload(event, source);
    await deliverAlert(payload, { env, fetchImpl, log, error, filePath });
    alerts.push(payload);
  }

  const writeStore = options.writeStore ?? env.PRIVILEGED_ALERT_STORE_PATH?.trim();
  if (writeStore) {
    const snapshot = {
      version: 1,
      source: "stolla-privileged-action-store",
      indexedThroughLedger:
        events.reduce((max, event) => Math.max(max, event.ledger ?? 0), 0) || null,
      events,
    };
    await writeFile(writeStore, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  }

  return { code: 0, alerts };
}

async function main() {
  try {
    const result = await runWorker(process.argv.slice(2));
    process.exitCode = result.code;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    console.error(`[privileged-alerts] ${message}`);
    process.exitCode = 1;
  }
}

const invokedDirectly =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  await main();
}
