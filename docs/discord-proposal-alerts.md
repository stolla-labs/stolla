# Discord proposal alerts

Issue [#482](https://github.com/stolla-labs/stolla/issues/482) lets a community
owner register one Discord incoming webhook. The app posts embeds for new
proposals, optional lifecycle events, and 24 hour / 1 hour vote-ending
reminders. Each embed deep-links to the community proposal page.

Slack and Telegram are out of scope. The dispatcher posts a small embed
payload so another sink can reuse the same event selection later.

## Settings

On `/communities/<community-id>/settings`, the owner can:

- add or replace a Discord webhook URL
- send a test ping
- remove the webhook
- toggle event types for that community

The browser never stores the URL. `GET /api/communities/<id>/discord-webhook`
returns `{ configured, events }` only.

## Server storage

Webhook URLs are encrypted with AES-256-GCM using
`DISCORD_WEBHOOK_ENCRYPTION_KEY` (64 hex characters). Ciphertext lives in
`DISCORD_WEBHOOK_STORE_PATH` (default `apps/web/.local/discord-webhooks.json`).
That directory is gitignored. Public API responses and client bundles never
include the URL.

Only `https://discord.com`, `discordapp.com`, `canary.discord.com`, and
`ptb.discord.com` incoming-webhook paths are accepted.

## Delivery window

The proposal indexer is the event source. `POST /api/discord/dispatch` reads
the JSON snapshot (`DISCORD_PROPOSAL_INDEX_PATH`, default
`apps/web/public/proposal-index.json`), decrypts each community webhook, and
posts outstanding alerts.

Call dispatch at least once per minute. A new `ProposalCreated` row is posted
on the next successful dispatch after the indexer records it, so the documented
delivery window is **60 seconds plus indexer lag**.

Reminders use the ~5 second ledger close assumption from
`lib/community/governanceDisplay.ts`. Remaining time is
`(voteEnd - indexedThroughLedger) * 5s`. A reminder fires once per threshold
per proposal. Delivery keys are stored next to the encrypted webhook so a
second dispatch does not spam Discord.

On first save, the webhook records `alertFromLedger` from the current index so
historical proposals are not replayed.

## Dispatch

```bash
curl -X POST "$DISCORD_APP_BASE_URL/api/discord/dispatch" \
  -H "Authorization: Bearer $DISCORD_DISPATCH_SECRET"
```

Protect the route with `DISCORD_DISPATCH_SECRET`. If the secret is missing,
dispatch fails closed.

## Safeguards

- Settings writes: 10 requests per community per minute
- Test pings: 1 per community per 30 seconds
- Discord posts: 5 per webhook per 2 seconds
- Logs and error strings redact Discord webhook URLs
- Fetch uses `redirect: "error"` so a webhook cannot bounce to another host

## Environment

| Variable | Purpose |
|---|---|
| `DISCORD_WEBHOOK_ENCRYPTION_KEY` | 32-byte hex key for webhook storage |
| `DISCORD_DISPATCH_SECRET` | Bearer token for the dispatch route |
| `DISCORD_APP_BASE_URL` | Origin used in embed deep links |
| `DISCORD_WEBHOOK_STORE_PATH` | Optional encrypted store path |
| `DISCORD_PROPOSAL_INDEX_PATH` | Optional proposal index JSON path |
