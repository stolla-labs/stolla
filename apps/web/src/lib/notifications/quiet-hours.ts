/**
 * Simple UTC quiet hours. A window that wraps midnight (22 → 7) is treated
 * as overnight. Equal start and end means the window is empty, so reminders
 * are never held.
 */

export type QuietHours = {
  enabled: boolean;
  startHour: number;
  endHour: number;
};

export const DEFAULT_QUIET_HOURS: QuietHours = {
  enabled: false,
  startHour: 22,
  endHour: 7,
};

export function isHour(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 23;
}

export function isInQuietHours(now: Date, quietHours: QuietHours): boolean {
  if (!quietHours.enabled) return false;
  if (!isHour(quietHours.startHour) || !isHour(quietHours.endHour)) return false;
  if (quietHours.startHour === quietHours.endHour) return false;
  const hour = now.getUTCHours();
  if (quietHours.startHour < quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour;
  }
  return hour >= quietHours.startHour || hour < quietHours.endHour;
}

export function parseQuietHours(value: unknown): QuietHours | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<QuietHours>;
  if (typeof raw.enabled !== "boolean") return null;
  if (!isHour(raw.startHour) || !isHour(raw.endHour)) return null;
  return {
    enabled: raw.enabled,
    startHour: raw.startHour,
    endHour: raw.endHour,
  };
}
