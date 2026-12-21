import { createHash } from "node:crypto";
import { discordPostRateLimiter, type SlidingWindowRateLimiter } from "./rate-limit";
import { redactSecrets } from "./redact";
import type { DiscordWebhookPayload } from "./types";
import { parseDiscordWebhookUrl } from "./webhook-url";

export type DiscordPostResult =
  | { ok: true; status: number }
  | { ok: false; status: number; retryable: boolean; message: string };

function webhookRateKey(url: string): string {
  return createHash("sha256").update(url).digest("hex");
}

export async function postDiscordWebhook(options: {
  webhookUrl: string;
  payload: DiscordWebhookPayload;
  fetchImpl?: typeof fetch;
  limiter?: SlidingWindowRateLimiter;
  now?: number;
}): Promise<DiscordPostResult> {
  const parsed = parseDiscordWebhookUrl(options.webhookUrl);
  if (!parsed) {
    return {
      ok: false,
      status: 400,
      retryable: false,
      message: "Stored Discord webhook URL is invalid.",
    };
  }

  const limiter = options.limiter ?? discordPostRateLimiter;
  if (!limiter.tryAcquire(webhookRateKey(parsed.toString()), options.now ?? Date.now())) {
    return {
      ok: false,
      status: 429,
      retryable: true,
      message: "Discord webhook posts are rate-limited. Retry shortly.",
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(parsed.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.payload),
      redirect: "error",
    });
  } catch (error) {
    return {
      ok: false,
      status: 502,
      retryable: true,
      message: redactSecrets(
        error instanceof Error ? error.message : "Discord webhook request failed.",
      ),
    };
  }

  if (response.ok || response.status === 204) {
    return { ok: true, status: response.status };
  }

  return {
    ok: false,
    status: response.status,
    retryable: response.status === 429 || response.status >= 500,
    message: `Discord rejected the webhook post (HTTP ${response.status}).`,
  };
}
