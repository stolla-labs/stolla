# Privileged Timelock & Treasury Action Alerts (Issue #404)

Persistent event indexing and alerting consumer for privileged governance and treasury operations across `CommunityTimelock` and `CommunityTreasury` (ADR-006 follow-up).

## Event Schemas

All schemas align with the Soroban `#[contractevent]` definitions in `contracts/contracts/community-timelock/src/lib.rs` and `contracts/contracts/community-treasury/src/lib.rs`.

### 1. CommunityTimelock Events

| Event Name | Severity | Topic Fields | Data Fields |
|---|---|---|---|
| `ActionQueued` (`action_queued`) | `warning` | `action_id`, `proposal_id` | `governor`, `queued_ledger`, `earliest_ledger`, `expiry_ledger`, `batch_hash` |
| `ActionExecuted` (`action_executed`) | `high` | `action_id`, `proposal_id` | `executor`, `execution_ledger`, `batch_hash` |
| `ActionCancelled` (`action_cancelled`) | `high` | `action_id`, `proposal_id` | `guardian`, `cancellation_ledger`, `reason_hash` |
| `ActionExpired` (`action_expired`) | `info` | `action_id`, `proposal_id` | `earliest_ledger`, `expiry_ledger`, `marking_ledger` |

### 2. CommunityTreasury Events

| Event Name | Severity | Topic Fields | Data Fields |
|---|---|---|---|
| `TreasuryPayment` (`treasury_payment`) | `high` | `asset`, `recipient` | `amount`, `reference` |
| `PolicyChanged` (`policy_changed`) | `critical` | `asset` | `max_per_call`, `max_per_period`, `period_ledgers`, `recipients_restricted`, `removed` |
| `RecipientChanged` (`recipient_changed`) | `warning` | `asset`, `recipient` | `allowed` |

## Alert Payload Format

Each consumed privileged event emits a normalized JSON payload:

```json
{
  "schemaVersion": "1.0",
  "severity": "high",
  "source": "timelock",
  "eventType": "ActionExecuted",
  "contractId": "C...",
  "ledger": 123456,
  "txHash": "0x...",
  "timestamp": "2026-12-10T12:00:00.000Z",
  "summary": "Timelock action executed for proposal ... by ...",
  "fields": {
    "action_id": "...",
    "proposal_id": "...",
    "executor": "G..."
  }
}
```

## Configuration

| Environment Variable | Required | Default | Description |
|---|---|---|---|
| `PRIVILEGED_ALERT_WEBHOOK_URL` | No | unset | HTTP(S) webhook URL to receive JSON POST alerts. If unset, worker runs in log-only mode (fails soft). |
| `PRIVILEGED_ALERT_LOG_FILE` | No | unset | Optional path to append alert payloads as newline-delimited JSON (`*.jsonl`). |
| `PRIVILEGED_ALERT_CURSOR_FILE` | No | unset | Optional path to persist processed event keys across restarts. |
| `STELLAR_RPC_URL` | No | `https://soroban-testnet.stellar.org` | Soroban RPC endpoint when polling live events with `--rpc`. |
| `TIMELOCK_CONTRACT_ID` | No | unset | Timelock contract ID (`C...`) for RPC polling. |
| `TREASURY_CONTRACT_ID` | No | unset | Treasury contract ID (`C...`) for RPC polling. |

## Running the Worker

Run against a local fixture or exported indexer JSON store (#344):

```bash
node scripts/privileged-action-alerts.mjs --fixture path/to/events.json
```

Run in log-only mode with a persistent JSONL file sink:

```bash
PRIVILEGED_ALERT_LOG_FILE=./alerts.jsonl node scripts/privileged-action-alerts.mjs --store path/to/indexer-events.json
```

Run a one-shot Soroban RPC poll against configured contracts:

```bash
TIMELOCK_CONTRACT_ID=C... TREASURY_CONTRACT_ID=C... PRIVILEGED_ALERT_WEBHOOK_URL=https://hooks.example/alert \
  node scripts/privileged-action-alerts.mjs --rpc --start-ledger 123400
```

Run the test suite:

```bash
node --test scripts/privileged-action-alerts.test.mjs
```
