# Transaction error catalog

Mint, propose, vote, deploy, and pin flows map SDK/RPC failures through
`apps/web/src/lib/transactionErrors.ts`. Render catalog `title`, `body`, and
`cta`. Do not show raw `error.message` in the primary UI.

## Look up copy

```ts
import { mapTransactionError } from "@/lib/transactionErrors";

const mapped = mapTransactionError(error);
// mapped.code, mapped.title, mapped.body, mapped.cta, mapped.message
```

`message` is an alias of `body` for existing lifecycle hooks.

Unknown failures keep a truncated `diagnostic`. Render it only inside a
collapsible “Technical detail” control (`showDetail`).

Pin and config failures use `pin_config`, `pin_validation`, and `pin_failed`.
Those codes stay distinct from `wallet_rejected`.

## Add a mapping

1. Add a code to `TRANSACTION_ERROR_CATEGORIES` if the failure needs its own
   copy. Otherwise reuse an existing code.
2. Add `title`, `body`, `cta`, and `retryable` under `TRANSACTION_ERROR_CATALOG`.
3. Teach `classify()` (or `classifyPinError()`) to recognize the SDK/RPC
   strings. Match specific phrases before the generic `rejected` fallback.
4. Add a unit test in `transactionErrors.test.ts` with the representative
   string and the expected user-facing copy.
5. Keep contract error enums unchanged; map the strings the SDK already throws.
