#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";

const PRIVILEGED_EVENT_DEFS = {
  ActionQueued: { source: "timelock", severity: "warning", canonical: "ActionQueued" },
  action_queued: { source: "timelock", severity: "warning", canonical: "ActionQueued" },
  ActionExecuted: { source: "timelock", severity: "high", canonical: "ActionExecuted" },
  action_executed: { source: "timelock", severity: "high", canonical: "ActionExecuted" },
  ActionCancelled: { source: "timelock", severity: "high", canonical: "ActionCancelled" },
  action_cancelled: { source: "timelock", severity: "high", canonical: "ActionCancelled" },
  ActionExpired: { source: "timelock", severity: "info", canonical: "ActionExpired" },
  action_expired: { source: "timelock", severity: "info", canonical: "ActionExpired" },
  TreasuryPayment: { source: "treasury", severity: "high", canonical: "TreasuryPayment" },
  treasury_payment: { source: "treasury", severity: "high", canonical: "TreasuryPayment" },
  PolicyChanged: { source: "treasury", severity: "critical", canonical: "PolicyChanged" },
  policy_changed: { source: "treasury", severity: "critical", canonical: "PolicyChanged" },
  RecipientChanged: { source: "treasury", severity: "warning", canonical: "RecipientChanged" },
  recipient_changed: { source: "treasury", severity: "warning", canonical: "RecipientChanged" },
};

export function isPrivilegedEventType(eventType) {
  return typeof eventType === "string" && Object.hasOwn(PRIVILEGED_EVENT_DEFS, eventType);
}

function summarizeAlert(canonical, fields) {
  switch (canonical) {
    case "ActionQueued":
      return `Timelock action ${fields.action_id ?? "unknown"} queued (earliest ledger ${fields.earliest_ledger ?? "?"})`;
    case "ActionExecuted":
      return `Timelock action ${fields.action_id ?? "unknown"} executed by ${fields.executor ?? "unknown"}`;
    case "ActionCancelled":
      return `Timelock action ${fields.action_id ?? "unknown"} cancelled by ${fields.guardian ?? "unknown"}`;
    case "ActionExpired":
      return `Timelock action ${fields.action_id ?? "unknown"} marked expired at ledger ${fields.marking_ledger ?? "?"}`;
    case "TreasuryPayment":
      return `Treasury spend of ${fields.amount ?? "?"} (${fields.asset ?? "unknown"}) to ${fields.recipient ?? "unknown"}`;
    case "PolicyChanged":
      return `Treasury spend policy updated for asset ${fields.asset ?? "unknown"} (removed=${Boolean(fields.removed)})`;
    case "RecipientChanged":
      return `Treasury allowlist updated for ${fields.recipient ?? "unknown"} (allowed=${Boolean(fields.allowed)})`;
    default:
      return `Privileged event ${canonical}`;
  }
}

/**
 * Normalizes a raw event from either an indexer store (#344) or a fixture/RPC
 * payload into a structured alert payload, or returns null for non-privileged events.
 */
export function normalizePrivilegedEvent(rawEvent) {
  if (!rawEvent || typeof rawEvent !== "object") return null;

  const rawType = rawEvent.eventType ?? rawEvent.type ?? rawEvent.topicName ?? rawEvent.topic?.[0];
  if (!isPrivilegedEventType(rawType)) return null;

  const def = PRIVILEGED_EVENT_DEFS[rawType];
  const fields =
    rawEvent.fields && typeof rawEvent.fields === "object"
      ? { ...rawEvent.fields }
      : { ...(rawEvent.data && typeof rawEvent.data === "object" ? rawEvent.data : {}) };

  const contractId = rawEvent.contractId ?? rawEvent.contract_id ?? "unknown";
  const ledger = Number.isFinite(Number(rawEvent.ledger)) ? Number(rawEvent.ledger) : null;
  const txHash = rawEvent.txHash ?? rawEvent.tx_hash ?? null;
  const timestamp = rawEvent.timestamp ?? rawEvent.ledgerClosedAt ?? new Date().toISOString();

  return {
    schemaVersion: "1.0",
    severity: def.severity,
    source: def.source,
    eventType: def.canonical,
    contractId,
    ledger,
    txHash,
    timestamp,
    summary: summarizeAlert(def.canonical, fields),
    fields,
  };
}

export function eventDedupeKey(payload) {
  return [
    payload.contractId ?? "unknown",
    payload.ledger ?? "na",
    payload.txHash ?? "na",
    payload.eventType,
    payload.fields?.action_id ?? payload.fields?.recipient ?? "",
  ].join(":");
}

/**
 * Dispatches one alert payload to the configured webhook and/or log file sink.
 * When `webhookUrl` is absent, fails soft in log-only mode without throwing.
 */
export async function dispatchAlert(payload, options = {}) {
  const {
    webhookUrl = process.env.PRIVILEGED_ALERT_WEBHOOK_URL || "",
    logFile = process.env.PRIVILEGED_ALERT_LOG_FILE || "",
    fetchImpl = globalThis.fetch,
    logger = console,
  } = options;

  const trimmedWebhook = typeof webhookUrl === "string" ? webhookUrl.trim() : "";

  if (logFile) {
    fs.mkdirSync(path.dirname(path.resolve(logFile)), { recursive: true });
    fs.appendFileSync(logFile, `${JSON.stringify(payload)}\n`, "utf8");
  }

  if (!trimmedWebhook) {
    logger.log(`[privileged-alert][log-only] ${JSON.stringify(payload)}`);
    return { delivered: true, mode: "log-only", webhookStatus: null };
  }

  try {
    const res = await fetchImpl(trimmedWebhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res || !res.ok) {
      const status = res?.status ?? 0;
      logger.warn(`[privileged-alert][webhook-soft-fail] HTTP ${status}: ${JSON.stringify(payload)}`);
      return { delivered: false, mode: "webhook-soft-fail", webhookStatus: status };
    }

    return { delivered: true, mode: "webhook", webhookStatus: res.status };
  } catch (err) {
    logger.warn(
      `[privileged-alert][webhook-soft-fail] ${err instanceof Error ? err.message : String(err)}: ${JSON.stringify(payload)}`,
    );
    return { delivered: false, mode: "webhook-soft-fail", webhookStatus: null };
  }
}

/**
 * Consumes an array of raw events, filtering to privileged Timelock/Treasury
 * events, deduplicating seen keys, and dispatching alerts.
 */
export async function consumeEvents(rawEvents, options = {}) {
  const seenKeys = options.seenKeys instanceof Set ? options.seenKeys : new Set();
  const alerts = [];
  const deliveries = [];

  for (const raw of Array.isArray(rawEvents) ? rawEvents : []) {
    const payload = normalizePrivilegedEvent(raw);
    if (!payload) continue;

    const key = eventDedupeKey(payload);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    alerts.push(payload);
    const result = await dispatchAlert(payload, options);
    deliveries.push({ key, payload, ...result });
  }

  return {
    processed: Array.isArray(rawEvents) ? rawEvents.length : 0,
    alerted: alerts.length,
    alerts,
    deliveries,
  };
}

export async function fetchRpcEvents({ rpcUrl = DEFAULT_RPC_URL, startLedger, contracts = [] }) {
  const validContracts = contracts.filter(Boolean);
  if (!rpcUrl || validContracts.length === 0) return [];

  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "getEvents",
    params: {
      startLedger: startLedger ?? 1,
      filters: [{ type: "contract", contractIds: validContracts }],
      pagination: { limit: 100 },
    },
  };

  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`RPC getEvents failed with status ${res.status}`);
  }
  const json = await res.json();
  return json?.result?.events ?? [];
}

export function parseCliArgs(args) {
  const opts = {
    fixture: null,
    store: null,
    rpc: false,
    rpcUrl: process.env.STELLAR_RPC_URL || DEFAULT_RPC_URL,
    startLedger: undefined,
    contracts: [process.env.TIMELOCK_CONTRACT_ID, process.env.TREASURY_CONTRACT_ID].filter(Boolean),
    webhookUrl: process.env.PRIVILEGED_ALERT_WEBHOOK_URL || "",
    logFile: process.env.PRIVILEGED_ALERT_LOG_FILE || "",
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--rpc") {
      opts.rpc = true;
    } else if (arg === "--fixture") {
      opts.fixture = args[++i];
    } else if (arg === "--store") {
      opts.store = args[++i];
    } else if (arg === "--rpc-url") {
      opts.rpcUrl = args[++i];
    } else if (arg === "--start-ledger") {
      opts.startLedger = Number(args[++i]);
    } else if (arg === "--contract") {
      opts.contracts.push(args[++i]);
    } else if (arg === "--webhook-url") {
      opts.webhookUrl = args[++i];
    } else if (arg === "--log-file") {
      opts.logFile = args[++i];
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      "Usage: node scripts/privileged-action-alerts.mjs [--fixture FILE | --store FILE | --rpc --contract ID --start-ledger N] [--webhook-url URL] [--log-file FILE]",
    );
    return;
  }

  let events = [];
  const sourceFile = opts.fixture || opts.store;
  if (sourceFile) {
    const parsed = JSON.parse(fs.readFileSync(sourceFile, "utf8"));
    events = Array.isArray(parsed) ? parsed : parsed.events ?? [];
  } else if (opts.rpc) {
    events = await fetchRpcEvents({
      rpcUrl: opts.rpcUrl,
      startLedger: opts.startLedger,
      contracts: opts.contracts,
    });
  } else {
    throw new Error("Specify --fixture <file>, --store <file>, or --rpc");
  }

  const summary = await consumeEvents(events, {
    webhookUrl: opts.webhookUrl,
    logFile: opts.logFile,
  });
  console.log(
    JSON.stringify({ ok: true, processed: summary.processed, alerted: summary.alerted }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
