import {
  DISCORD_ALERT_EVENTS,
  DEFAULT_DISCORD_EVENT_TOGGLES,
  type DiscordAlertEvent,
  type DiscordEventToggles,
} from "./types";

export function parseEventToggles(value: unknown): DiscordEventToggles | null {
  if (value === undefined || value === null) {
    return { ...DEFAULT_DISCORD_EVENT_TOGGLES };
  }
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const toggles = { ...DEFAULT_DISCORD_EVENT_TOGGLES };
  for (const event of DISCORD_ALERT_EVENTS) {
    if (event in input) {
      if (typeof input[event] !== "boolean") return null;
      toggles[event] = input[event];
    }
  }
  return toggles;
}

export function isDiscordAlertEvent(value: string): value is DiscordAlertEvent {
  return (DISCORD_ALERT_EVENTS as readonly string[]).includes(value);
}
