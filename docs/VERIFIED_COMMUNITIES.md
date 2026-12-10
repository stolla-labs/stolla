# Stolla Verified Communities

The **Stolla Verified** badge helps users distinguish reviewed flagship communities from impersonators.

## Important Disclaimer

Stolla Verified confirms only that the community's contract IDs and public metadata were reviewed against our listing criteria. It is **not** a financial audit, endorsement, guarantee of token value, or investment advice.

## Review Criteria

1. **Authentic identity:** Project name, description, and external links match official project channels without impersonation.
2. **Valid contracts:** Deployed NFT and Governor contract addresses match the registry record and respond on the configured Stellar network.
3. **Working metadata:** The metadata document resolves reliably and matches the expected schema.

## Configuration

Operators manage the allowlist in `apps/web/src/lib/community/verified.ts` (`DEFAULT_VERIFIED_COMMUNITY_IDS`) or via `NEXT_PUBLIC_VERIFIED_COMMUNITIES` (comma-separated community IDs).
