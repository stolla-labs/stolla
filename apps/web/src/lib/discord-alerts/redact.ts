const DISCORD_WEBHOOK_PATTERN =
  /https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/webhooks\/[^\s"'<>\\]+/gi;

const GENERIC_WEBHOOK_TOKEN_PATTERN =
  /\/api\/webhooks\/\d+\/[\w-]+/gi;

/** Strip Discord webhook URLs and path tokens from logs and error text. */
export function redactSecrets(value: string): string {
  return value
    .replace(DISCORD_WEBHOOK_PATTERN, "[redacted-discord-webhook]")
    .replace(GENERIC_WEBHOOK_TOKEN_PATTERN, "/api/webhooks/[redacted]");
}

export function redactUnknown(value: unknown): string {
  if (typeof value === "string") return redactSecrets(value);
  if (value instanceof Error) return redactSecrets(value.message);
  try {
    return redactSecrets(JSON.stringify(value));
  } catch {
    return "[unserializable]";
  }
}

/** True when a serialized payload still contains a Discord webhook URL. */
export function containsDiscordWebhookSecret(value: unknown): boolean {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  DISCORD_WEBHOOK_PATTERN.lastIndex = 0;
  GENERIC_WEBHOOK_TOKEN_PATTERN.lastIndex = 0;
  return DISCORD_WEBHOOK_PATTERN.test(text) || GENERIC_WEBHOOK_TOKEN_PATTERN.test(text);
}
