import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  consumeEvents,
  dispatchAlert,
  isPrivilegedEventType,
  normalizePrivilegedEvent,
} from "./privileged-action-alerts.mjs";

const FIXTURE_EVENTS = [
  {
    eventType: "ActionQueued",
    contractId: "CTIMELOCK0001",
    ledger: 1001,
    txHash: "0xqueue1",
    timestamp: "2026-12-10T10:00:00Z",
    fields: {
      action_id: "act-1",
      proposal_id: "prop-1",
      governor: "CGOV1",
      queued_ledger: 1001,
      earliest_ledger: 1201,
      expiry_ledger: 5000,
    },
  },
  {
    eventType: "ActionExecuted",
    contractId: "CTIMELOCK0001",
    ledger: 1205,
    txHash: "0xexec1",
    timestamp: "2026-12-10T10:15:00Z",
    fields: {
      action_id: "act-1",
      proposal_id: "prop-1",
      executor: "GEXEC1",
      execution_ledger: 1205,
    },
  },
  {
    eventType: "ActionCancelled",
    contractId: "CTIMELOCK0001",
    ledger: 1210,
    txHash: "0xcancel1",
    timestamp: "2026-12-10T10:20:00Z",
    fields: {
      action_id: "act-2",
      proposal_id: "prop-2",
      guardian: "GGUARD1",
      cancellation_ledger: 1210,
    },
  },
  {
    eventType: "TreasuryPayment",
    contractId: "CTREASURY0001",
    ledger: 1220,
    txHash: "0xspend1",
    timestamp: "2026-12-10T10:25:00Z",
    fields: {
      asset: "CUSDC",
      recipient: "GRECIP1",
      amount: "2500000000",
      reference: "grant-milestone-1",
    },
  },
  {
    eventType: "ProposalCreated",
    contractId: "CGOV0001",
    ledger: 990,
    txHash: "0xignored",
    fields: { proposal_id: "prop-1" },
  },
];

describe("privileged-action-alerts (#404)", () => {
  it("normalizes privileged Timelock and Treasury fixture events and ignores unrelated events", () => {
    assert.equal(isPrivilegedEventType("ActionQueued"), true);
    assert.equal(isPrivilegedEventType("TreasuryPayment"), true);
    assert.equal(isPrivilegedEventType("ProposalCreated"), false);

    const normalized = FIXTURE_EVENTS.map(normalizePrivilegedEvent).filter(Boolean);
    assert.equal(normalized.length, 4);
    assert.deepEqual(
      normalized.map((a) => ({ eventType: a.eventType, severity: a.severity, source: a.source })),
      [
        { eventType: "ActionQueued", severity: "warning", source: "timelock" },
        { eventType: "ActionExecuted", severity: "high", source: "timelock" },
        { eventType: "ActionCancelled", severity: "high", source: "timelock" },
        { eventType: "TreasuryPayment", severity: "high", source: "treasury" },
      ],
    );
  });

  it("fails soft in log-only mode when webhook config is missing and writes JSONL log file", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stolla-alerts-"));
    const logFile = path.join(tmpDir, "alerts.jsonl");
    const logged = [];
    const mockLogger = {
      log: (msg) => logged.push(msg),
      warn: (msg) => logged.push(msg),
    };

    try {
      const result = await consumeEvents(FIXTURE_EVENTS, {
        webhookUrl: "",
        logFile,
        logger: mockLogger,
      });

      assert.equal(result.processed, 5);
      assert.equal(result.alerted, 4);
      assert.ok(result.deliveries.every((d) => d.mode === "log-only" && d.delivered === true));
      assert.equal(logged.length, 4);

      const lines = fs.readFileSync(logFile, "utf8").trim().split("\n");
      assert.equal(lines.length, 4);
      const parsedLast = JSON.parse(lines[3]);
      assert.equal(parsedLast.eventType, "TreasuryPayment");
      assert.equal(parsedLast.fields.recipient, "GRECIP1");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("posts JSON payload when webhook is configured and fails soft on webhook error", async () => {
    const payload = normalizePrivilegedEvent(FIXTURE_EVENTS[1]);
    const sent = [];

    const okDelivery = await dispatchAlert(payload, {
      webhookUrl: "https://alerts.example.test/webhook",
      fetchImpl: async (url, init) => {
        sent.push({ url, body: JSON.parse(init.body) });
        return { ok: true, status: 202 };
      },
      logger: { log() {}, warn() {} },
    });
    assert.equal(okDelivery.delivered, true);
    assert.equal(okDelivery.mode, "webhook");
    assert.equal(okDelivery.webhookStatus, 202);
    assert.equal(sent[0].body.eventType, "ActionExecuted");

    const failedDelivery = await dispatchAlert(payload, {
      webhookUrl: "https://alerts.example.test/webhook",
      fetchImpl: async () => ({ ok: false, status: 503 }),
      logger: { log() {}, warn() {} },
    });
    assert.equal(failedDelivery.delivered, false);
    assert.equal(failedDelivery.mode, "webhook-soft-fail");
    assert.equal(failedDelivery.webhookStatus, 503);
  });
});
