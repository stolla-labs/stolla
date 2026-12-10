export type IncidentSeverity = "info" | "warn" | "critical";

export interface IncidentPayload {
  id: string;
  severity: IncidentSeverity;
  message: string;
  statusUrl?: string;
  statusLabel?: string;
}

export const INCIDENT_DISMISS_SESSION_KEY = "stolla.incident.dismissed.session";

export function parseIncidentPayload(raw: unknown): IncidentPayload | null {
  if (!raw) return null;

  let value = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      value = JSON.parse(trimmed);
    } catch {
      return {
        id: "env-incident",
        severity: "info",
        message: trimmed,
      };
    }
  }

  if (!value || typeof value !== "object") return null;
  const obj = value as Record<string, unknown>;
  const message = typeof obj.message === "string" ? obj.message.trim() : "";
  if (!message) return null;

  const rawSeverity =
    typeof obj.severity === "string" ? obj.severity.toLowerCase() : "info";
  const severity: IncidentSeverity =
    rawSeverity === "critical" || rawSeverity === "warn" || rawSeverity === "info"
      ? rawSeverity
      : "info";

  const id =
    typeof obj.id === "string" && obj.id.trim()
      ? obj.id.trim()
      : `${severity}:${message.slice(0, 32)}`;

  const statusUrl =
    typeof obj.statusUrl === "string" && obj.statusUrl.trim()
      ? obj.statusUrl.trim()
      : undefined;
  const statusLabel =
    typeof obj.statusLabel === "string" && obj.statusLabel.trim()
      ? obj.statusLabel.trim()
      : undefined;

  return { id, severity, message, statusUrl, statusLabel };
}

export function isIncidentDismissed(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(INCIDENT_DISMISS_SESSION_KEY) === id;
  } catch {
    return false;
  }
}

export function dismissIncidentForSession(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(INCIDENT_DISMISS_SESSION_KEY, id);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}
