# Telegram vote reminders

Members who leave the dApp can opt into Telegram reminders for new proposals
and for votes that end in 24 hours or 1 hour.

## Link flow

1. Connect a wallet and open `/settings/reminders`.
2. Generate a one-time code. The code expires after 15 minutes and can be
   used once.
3. Start the Telegram bot with `/start CODE`. The server stores a mapping
   from the wallet address to the Telegram chat id.

Unlinked wallets are never messaged. Chat ids are not returned by the public
status API.

## Preferences

The same page stores event-type toggles and simple UTC quiet hours. **Disable
all reminders** turns every event off in one action without requiring a
Telegram command. `/unsubscribe` in Telegram deletes the wallet ↔ chat id
mapping, so later deliveries skip that wallet.

Reminders include a deep link to `/communities/<id>/proposals/<proposalId>`.

## Privacy

Stolla stores:

- wallet address ↔ Telegram chat id
- event preferences, quiet hours, and followed community ids

It does not store seed phrases, private keys, or message history beyond what
Telegram itself retains.

## Delivery

`POST /api/notifications/dispatch` fans a governance event out through the
shared reminder dispatcher. Telegram is the channel in this change. Discord
webhooks can register on the same dispatcher later.

Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, and optionally
`TELEGRAM_WEBHOOK_SECRET`. Protect dispatch with
`NOTIFICATIONS_DISPATCH_SECRET`. Reminder state is process-local; a restart
clears links until members opt in again.

## Out of scope

SMS and marketing messages unrelated to governance events.
