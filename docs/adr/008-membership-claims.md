# ADR-008: Membership claim campaigns

## Status

Accepted for claim-enabled Community NFT deployments

## Decision

The current Community NFT owner publishes a claim policy in an authenticated
`configure_claim` transaction. This is an **owner-signed Merkle root**, not an
off-chain server permission check. The policy contains a cap, a shared NFT
metadata URI, and either a root plus an IPFS allowlist URI or no root for open
claim. The owner can pause or resume it with `set_claim_active`. Reconfiguring
starts a new campaign ID and resets its claim count.

For an allowlist, the owner uploads a CSV (one Stellar G address per line,
optional `address` header) or JSON array. The web app rejects invalid or
duplicate addresses, sorts them, pins the canonical JSON array to IPFS, and
signs its Merkle root on-chain. Uploads are limited to 4,000 addresses to fit
the existing 256 KB JSON pin limit. Leaf = SHA-256 of the UTF-8 Stellar G address.
Parent = SHA-256 of the two 32-byte child hashes in ascending byte order. An
odd final node is paired with itself. Claimants fetch the pinned list and
recompute the root before constructing a proof. The IPFS document is public;
membership of the allowlist is not private.

`claim(account, proof)` requires `account` authorization and always mints to
that account. The NFT contract checks the root, campaign cap, active flag,
expiration, and the account's per-campaign claim marker in one transaction.
The marker and mint are atomic. Owner-only `mint` remains independent and does
not consume campaign supply. A campaign expires before its earliest 30-day
claim marker can expire; owners publish a new campaign to continue claiming.
This bounded lifetime is necessary to preserve exactly-once claims under the
contract's existing 30-day storage TTL policy.

The claim page uses the on-chain campaign as the source of truth. A missing or
unverifiable IPFS list prevents allowlist claims; it never falls back to open
claim. The page reports denial reasons and, after mint, links to the existing
self-delegation flow required by ADR-001. Existing deployed NFTs need an
authorized contract upgrade before this page can offer claims.
