# Privileged Timelock and Treasury action alerts

Ops need a durable signal when a community queues, executes, or cancels a
timelocked action, or when the Treasury spends. This document lists the event
fields the alert worker consumes and how to run that worker.

The contracts follow [ADR-006](./adr/006-timelock-treasury-execution.md).
`CommunityTimelock` (#345) emits the queue, execute, and cancel events.
`CommunityTreasury` (#346) emits `treasury_payment`. RPC retention is bounded,
so the worker can also read a JSON store: either the local proposal-event
index from #344 or a privileged-action snapshot written by this script.

This is not a hosted observability stack and it does not page PagerDuty.

## Event field list

Addresses use StrKey encoding. 32-byte ids and hashes are lowercase hex.
Ledger numbers are `u32` sequence numbers. Amounts are decimal strings of the
asset's smallest unit.

### `action_queued` (`CommunityTimelock`)

| Field | Location | Meaning |
| --- | --- | --- |
| `action_id` | topic | Domain-separated Timelock action id |
| `proposal_id` | topic | Governor proposal id |
| `governor` | value | Governor that authorized the queue |
| `queued_ledger` | value | Ledger when the action was queued |
| `earliest_ledger` | value | First ledger when `execute` is allowed |
| `expiry_ledger` | value | Last ledger when `execute` is allowed |
| `batch_hash` | value | Hash of the stored target/function/arg batch |

ADR-006 also names an executor policy and a full action digest on this event.
The current contract publishes `batch_hash` and exposes the batch through
`get_action(action_id)`. The worker records the fields the contract actually
emits and does not invent the missing policy blob.

### `action_executed` (`CommunityTimelock`)

| Field | Location | Meaning |
| --- | --- | --- |
| `action_id` | topic | Action that ran |
| `proposal_id` | topic | Governor proposal id |
| `executor` | value | Account that submitted `execute` |
| `execution_ledger` | value | Ledger of the successful execution |
| `batch_hash` | value | Same batch hash stored at queue time |

### `action_cancelled` (`CommunityTimelock`)

| Field | Location | Meaning |
| --- | --- | --- |
| `action_id` | topic | Action the Guardian cancelled |
| `proposal_id` | topic | Governor proposal id |
| `guardian` | value | Guardian address that authorized cancel |
| `cancellation_ledger` | value | Ledger of the cancellation |
| `reason_hash` | value | Public reason hash |

### `treasury_payment` (`CommunityTreasury`)

| Field | Location | Meaning |
| --- | --- | --- |
| `asset` | topic | SEP-41 asset contract |
| `recipient` | topic | Payment destination |
| `amount` | value | Raw `i128` amount |
| `reference` | value | Caller-supplied bytes, typically the Timelock action id |

ADR-006 lists `action_id` on this event. The current Treasury stores the
caller-supplied `reference` and does not independently attest a Timelock
action id. The alert payload keeps `reference` as emitted.

Governor `ProposalQueued` / `ProposalExecuted` / `ProposalCancelled` rows in
the #344 index are signaling-lifecycle hints. They are not Timelock or
Treasury events, so the worker ignores them unless a snapshot also carries
one of the four names above.

## Alert payload

Each accepted event becomes one JSON object:

```json
{
  "schemaVersion": 1,
  "kind": "privileged_action",
  "event": "treasury_payment",
  "sourceKind": "treasury",
  "severity": "critical",
  "summary": "Treasury spend",
  "ingestSource": "fixture",
  "contractId": "C...",
  "ledger": 36000,
  "txHash": "...",
  "sourceEventId": "...",
  "fields": {
    "asset": "C...",
    "recipient": "G...",
    "amount": "15000000",
    "reference": "..."
  }
}
```

`action_queued` and `action_cancelled` use severity `warning`.
`action_executed` and `treasury_payment` use severity `critical`.

The worker always writes the payload to stdout. Optional sinks:

| Config | Behavior |
| --- | --- |
| `PRIVILEGED_ALERT_WEBHOOK_URL` unset | Log-only. The process still exits 0 after printing payloads. |
| `PRIVILEGED_ALERT_WEBHOOK_URL` set | `POST` the same JSON to that URL. A webhook HTTP or network failure is logged; the stdout copy is kept. |
| `PRIVILEGED_ALERT_FILE` set | Append one JSON line per alert. |

## Run the worker

From the repository root, after `npm ci`:

```bash
# Fixture replay. Use this to prove the payload shape without RPC.
node scripts/privileged-action-alerts.mjs \
  --fixture scripts/fixtures/privileged-action-events.json

# Read a privileged-action JSON store.
node scripts/privileged-action-alerts.mjs \
  --store scripts/fixtures/privileged-action-store.json

# Read the #344 proposal-index snapshot. An empty or Governor-only
# snapshot logs that no privileged events were found and exits 0.
node scripts/privileged-action-alerts.mjs \
  --store apps/web/public/proposal-index.json

# One-shot RPC poll. start ledger must still be inside provider retention.
PRIVILEGED_ALERT_TIMELOCK_CONTRACT_ID=C... \
PRIVILEGED_ALERT_TREASURY_CONTRACT_ID=C... \
PRIVILEGED_ALERT_START_LEDGER=1500000 \
node scripts/privileged-action-alerts.mjs --rpc

# Persist the ingested privileged events for a later --store run.
node scripts/privileged-action-alerts.mjs \
  --rpc --start-ledger 1500000 \
  --timelock C... --treasury C... \
  --write-store /tmp/privileged-action-store.json
```

Send alerts to a webhook or file:

```bash
PRIVILEGED_ALERT_WEBHOOK_URL=https://example.invalid/stolla-alerts \
PRIVILEGED_ALERT_FILE=/tmp/privileged-alerts.jsonl \
node scripts/privileged-action-alerts.mjs \
  --fixture scripts/fixtures/privileged-action-events.json
```

`PRIVILEGED_ALERT_RPC_URL` overrides the default public testnet RPC
(`https://soroban-testnet.stellar.org`). The worker is read-only. It does
not sign transactions.

## Tests

```bash
node --test scripts/privileged-action-alerts.test.mjs
```

The suite uses checked-in fixtures. It asserts that queue, execute, cancel,
and spend events produce alert payloads, that a missing webhook stays in
log-only mode, and that the file sink, webhook POST, JSON store, #344
snapshot, and a mocked RPC page all ingest.
