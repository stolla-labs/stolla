# Reading Stolla contract events

Select the network and emitting contract first. Decode the topic vector from left to right. The first symbol names the event. The remaining topics appear in declaration order. The payload column lists named fields after decoding the Soroban event data. A dash means no application fields. Preserve 32-byte identifiers and hashes as 64 hex digits, arbitrary bytes as hex and addresses as full StrKeys. Keep 128-bit integers as decimal strings in JSON.

## Sources and coverage

The list follows the Rust contract event declarations under [contracts](../contracts/contracts) and the Governor and Votes traits from stellar-governance 0.7.2. Community NFT delegates voting to the Votes implementation. Its token transfer events are separate from voting events. Governor queueing depends on the deployed implementation. A Timelock action ID and a Governor proposal ID identify different records.

The web [proposal decoder](../apps/web/src/lib/proposal-events/decode.ts) recognizes proposal creation, voting, queueing, execution and cancellation. The [voter lookup](../apps/web/src/lib/proposal-events/votes.ts) scans for vote_cast and matches the third topic. The other rows below are for external consumers and are outside that proposal feed.

## Reading retained history

Page by RPC cursor and deduplicate on network and event ID. Save a checkpoint only after the page is stored. If retention has passed the deployment ledger, record the gap and display partial history. An empty page cannot establish that older events never occurred. [ADR-004](adr/004-proposal-discovery.md) calls for persistent indexing when history falls outside retention, replay or repairs must be guaranteed, page counts become costly, or cross-community queries and availability require it. See also [execution semantics](adr/006-timelock-treasury-execution.md).

## Governor

| Event symbol | Additional topics | Payload fields |
| --- | --- | --- |
| `proposal_created` | `proposal_id: BytesN<32>`, `proposer: Address` | `targets: Vec<Address>`, `functions: Vec<Symbol>`, `args: Vec<Vec<Val>>`, `vote_snapshot: u32`, `vote_end: u32`, `description: String` |
| `vote_cast` | `voter: Address`, `proposal_id: BytesN<32>` | `vote_type: u32`, `weight: u128`, `reason: String` |
| `proposal_queued` | `proposal_id: BytesN<32>` | `eta: u32` |
| `proposal_executed` | `proposal_id: BytesN<32>` | — |
| `proposal_cancelled` | `proposal_id: BytesN<32>` | — |
| `quorum_changed` | — | `old_quorum: u128`, `new_quorum: u128` |

Synthetic decoded fixtures for the table above use a common JSON representation. Each record illustrates one schema independently.

```json
[
  {"topics": ["proposal_created", "abababababababababababababababababababababababababababababababab", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"targets": ["CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD"], "functions": ["pause"], "args": [[]], "vote_snapshot": 12, "vote_end": 90, "description": "Example"}},
  {"topics": ["vote_cast", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "abababababababababababababababababababababababababababababababab"], "data": {"vote_type": 1, "weight": "25", "reason": "Example"}},
  {"topics": ["proposal_queued", "abababababababababababababababababababababababababababababababab"], "data": {"eta": 12}},
  {"topics": ["proposal_executed", "abababababababababababababababababababababababababababababababab"], "data": {}},
  {"topics": ["proposal_cancelled", "abababababababababababababababababababababababababababababababab"], "data": {}},
  {"topics": ["quorum_changed"], "data": {"old_quorum": "25", "new_quorum": "25"}}
]
```

## NFT votes

| Event symbol | Additional topics | Payload fields |
| --- | --- | --- |
| `delegate_changed` | `delegator: Address` | `from_delegate: Option<Address>`, `to_delegate: Address` |
| `delegate_votes_changed` | `delegate: Address` | `previous_votes: u128`, `new_votes: u128` |

Synthetic decoded fixtures for the table above use a common JSON representation. Each record illustrates one schema independently.

```json
[
  {"topics": ["delegate_changed", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"from_delegate": null, "to_delegate": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"}},
  {"topics": ["delegate_votes_changed", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"previous_votes": "25", "new_votes": "25"}}
]
```

## Timelock

| Event symbol | Additional topics | Payload fields |
| --- | --- | --- |
| `action_queued` | `action_id: BytesN<32>`, `proposal_id: BytesN<32>` | `governor: Address`, `queued_ledger: u32`, `earliest_ledger: u32`, `expiry_ledger: u32`, `batch_hash: BytesN<32>` |
| `action_executed` | `action_id: BytesN<32>`, `proposal_id: BytesN<32>` | `executor: Address`, `execution_ledger: u32`, `batch_hash: BytesN<32>` |
| `action_cancelled` | `action_id: BytesN<32>`, `proposal_id: BytesN<32>` | `guardian: Address`, `cancellation_ledger: u32`, `reason_hash: BytesN<32>` |
| `action_expired` | `action_id: BytesN<32>`, `proposal_id: BytesN<32>` | `earliest_ledger: u32`, `expiry_ledger: u32`, `marking_ledger: u32` |

Synthetic decoded fixtures for the table above use a common JSON representation. Each record illustrates one schema independently.

```json
[
  {"topics": ["action_queued", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "abababababababababababababababababababababababababababababababab"], "data": {"governor": "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD", "queued_ledger": 10, "earliest_ledger": 20, "expiry_ledger": 50, "batch_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"}},
  {"topics": ["action_executed", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "abababababababababababababababababababababababababababababababab"], "data": {"executor": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "execution_ledger": 25, "batch_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"}},
  {"topics": ["action_cancelled", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "abababababababababababababababababababababababababababababababab"], "data": {"guardian": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "cancellation_ledger": 12, "reason_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"}},
  {"topics": ["action_expired", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "abababababababababababababababababababababababababababababababab"], "data": {"earliest_ledger": 20, "expiry_ledger": 50, "marking_ledger": 51}}
]
```

## Treasury

| Event symbol | Additional topics | Payload fields |
| --- | --- | --- |
| `deposited` | `asset: Address`, `from: Address` | `amount: i128` |
| `treasury_payment` | `asset: Address`, `recipient: Address` | `amount: i128`, `reference: Bytes` |
| `policy_changed` | `asset: Address` | `max_per_call: i128`, `max_per_period: i128`, `period_ledgers: u32`, `recipients_restricted: bool`, `removed: bool` |
| `recipient_changed` | `asset: Address`, `recipient: Address` | `allowed: bool` |

Synthetic decoded fixtures for the table above use a common JSON representation. Each record illustrates one schema independently.

```json
[
  {"topics": ["deposited", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"amount": "150"}},
  {"topics": ["treasury_payment", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"amount": "150", "reference": "cafe"}},
  {"topics": ["policy_changed", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD"], "data": {"max_per_call": "150", "max_per_period": "150", "period_ledgers": 12, "recipients_restricted": true, "removed": true}},
  {"topics": ["recipient_changed", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"allowed": true}}
]
```

## Factory

| Event symbol | Additional topics | Payload fields |
| --- | --- | --- |
| `community_activity_changed` | `community_id: BytesN<32>`, `operator: Address` | `activity: CommunityActivity` |
| `community_created` | `community_id: BytesN<32>`, `nft_contract: Address`, `governor_contract: Address` | `creator: Address`, `community_owner: Address`, `creation_index: u32`, `nft_wasm_hash: BytesN<32>`, `governor_wasm_hash: BytesN<32>`, `metadata_hash: BytesN<32>` |
| `factory_code_hashes_changed` | — | `old_nft_wasm_hash: BytesN<32>`, `new_nft_wasm_hash: BytesN<32>`, `old_governor_wasm_hash: BytesN<32>`, `new_governor_wasm_hash: BytesN<32>` |
| `factory_paused` | — | `paused: bool` |
| `ownership_transfer_started` | — | `old_owner: Address`, `pending_owner: Address`, `live_until_ledger: u32` |
| `ownership_transferred` | — | `old_owner: Address`, `new_owner: Address` |
| `community_owner_synced` | `community_id: BytesN<32>` | `old_owner: Address`, `new_owner: Address` |

Synthetic decoded fixtures for the table above use a common JSON representation. Each record illustrates one schema independently.

```json
[
  {"topics": ["community_activity_changed", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"], "data": {"activity": "Paused"}},
  {"topics": ["community_created", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD", "CAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAZTCD"], "data": {"creator": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "community_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "creation_index": 12, "nft_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "governor_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "metadata_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"}},
  {"topics": ["factory_code_hashes_changed"], "data": {"old_nft_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "new_nft_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "old_governor_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd", "new_governor_wasm_hash": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"}},
  {"topics": ["factory_paused"], "data": {"paused": true}},
  {"topics": ["ownership_transfer_started"], "data": {"old_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "pending_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "live_until_ledger": 12}},
  {"topics": ["ownership_transferred"], "data": {"old_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "new_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"}},
  {"topics": ["community_owner_synced", "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd"], "data": {"old_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2", "new_owner": "GAGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYXH2"}}
]
```
