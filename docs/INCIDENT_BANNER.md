# Incident Banner System

Operators can surface a global incident banner (`info`, `warn`, or `critical`) during Stellar RPC, indexer, or app degradations without blocking guest browsing.

## Configuration

Set `NEXT_PUBLIC_INCIDENT_BANNER` to a JSON payload (or plain text message):

```json
{
  "id": "rpc-2026-12-10",
  "severity": "warn",
  "message": "Stellar Soroban RPC is experiencing elevated latency. Reads and simulations may be slower than usual.",
  "statusUrl": "https://status.stellar.org",
  "statusLabel": "Stellar Status"
}
```

Alternatively, `/api/health` can return an `incident` object with the same shape so operators can toggle the banner without rebuilding the frontend.

## Dismissal Behavior

- `info` and `warn` banners can be dismissed for the current browser session (`sessionStorage`).
- `critical` banners can be hidden in the current page view only and reappear on reload so urgent outages are not permanently suppressed.
