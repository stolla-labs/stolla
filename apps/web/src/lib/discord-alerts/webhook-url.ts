const DISCORD_WEBHOOK_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "canary.discord.com",
  "ptb.discord.com",
]);

const WEBHOOK_PATH = /^\/api\/webhooks\/\d+\/[\w-]+\/?$/;

/**
 * Accept only Discord incoming-webhook URLs. Host allowlisting blocks SSRF
 * against arbitrary endpoints if an owner pastes a different URL.
 */
export function parseDiscordWebhookUrl(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  if (!WEBHOOK_PATH.test(parsed.pathname)) return null;
  return parsed;
}

export function isDiscordWebhookUrl(value: unknown): boolean {
  return parseDiscordWebhookUrl(value) !== null;
}
