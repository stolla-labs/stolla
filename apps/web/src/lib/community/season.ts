export type GovernanceSeason = {
  id: string;
  name: string;
  /** ISO calendar date YYYY-MM-DD (UTC midnight start). */
  startDate: string;
  /** ISO calendar date YYYY-MM-DD (UTC end of day 23:59:59.999Z). */
  endDate: string;
  tag: string | null;
};

export type SeasonStore = {
  current: GovernanceSeason | null;
  archived: GovernanceSeason[];
};

export type SeasonWindowState =
  | { status: "none" }
  | { status: "upcoming"; startsInDays: number }
  | { status: "active"; percent: number; remainingDays: number }
  | { status: "ended" };

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function storageKey(communityId: string): string {
  return `stolla:community-season:v1:${communityId}`;
}

export function parseSeasonStartMs(dateStr: string): number | null {
  if (!ISO_DATE_REGEX.test(dateStr)) return null;
  const ms = Date.parse(`${dateStr}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function parseSeasonEndMs(dateStr: string): number | null {
  if (!ISO_DATE_REGEX.test(dateStr)) return null;
  const ms = Date.parse(`${dateStr}T23:59:59.999Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function validateSeasonInput(input: {
  name: string;
  startDate: string;
  endDate: string;
  tag?: string | null;
}): string | null {
  const name = input.name.trim();
  if (!name) return "Season name is required.";
  if (name.length > 80) return "Season name must be 80 characters or fewer.";
  const startMs = parseSeasonStartMs(input.startDate);
  const endMs = parseSeasonEndMs(input.endDate);
  if (startMs === null || endMs === null) {
    return "Start and end dates must use YYYY-MM-DD format.";
  }
  if (endMs <= startMs) {
    return "End date must be on or after the start date.";
  }
  if (input.tag && input.tag.trim().length > 40) {
    return "Season tag must be 40 characters or fewer.";
  }
  return null;
}

export function evaluateSeasonWindow(
  season: GovernanceSeason | null | undefined,
  nowMs = Date.now(),
): SeasonWindowState {
  if (!season) return { status: "none" };
  const startMs = parseSeasonStartMs(season.startDate);
  const endMs = parseSeasonEndMs(season.endDate);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return { status: "none" };
  }
  if (nowMs < startMs) {
    const startsInDays = Math.max(1, Math.ceil((startMs - nowMs) / 86_400_000));
    return { status: "upcoming", startsInDays };
  }
  if (nowMs > endMs) {
    return { status: "ended" };
  }
  const elapsed = nowMs - startMs;
  const duration = endMs - startMs;
  const percent = Math.min(100, Math.max(0, Math.round((elapsed / duration) * 100)));
  const remainingDays = Math.max(0, Math.ceil((endMs - nowMs) / 86_400_000));
  return { status: "active", percent, remainingDays };
}

/**
 * Syncs storage so a season whose endDate has elapsed moves into the archived
 * list automatically on read.
 */
export function readSeasonStore(
  communityId: string,
  nowMs = Date.now(),
): SeasonStore {
  if (typeof window === "undefined") return { current: null, archived: [] };
  try {
    const raw = window.localStorage.getItem(storageKey(communityId));
    if (!raw) return { current: null, archived: [] };
    const parsed = JSON.parse(raw) as Partial<SeasonStore>;
    let current = parsed.current ?? null;
    const archived = Array.isArray(parsed.archived) ? [...parsed.archived] : [];

    if (current && evaluateSeasonWindow(current, nowMs).status === "ended") {
      if (!archived.some((item) => item.id === current!.id)) {
        archived.unshift(current);
      }
      current = null;
      window.localStorage.setItem(
        storageKey(communityId),
        JSON.stringify({ current, archived }),
      );
    }
    return { current, archived };
  } catch {
    return { current: null, archived: [] };
  }
}

export function saveSeason(
  communityId: string,
  input: { name: string; startDate: string; endDate: string; tag?: string | null },
  nowMs = Date.now(),
): SeasonStore {
  const err = validateSeasonInput(input);
  if (err) throw new Error(err);

  const existing = readSeasonStore(communityId, nowMs);
  const archived = [...existing.archived];
  if (existing.current && !archived.some((item) => item.id === existing.current!.id)) {
    archived.unshift(existing.current);
  }

  const next: SeasonStore = {
    current: {
      id: `season-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: input.name.trim(),
      startDate: input.startDate,
      endDate: input.endDate,
      tag: input.tag?.trim() || null,
    },
    archived,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(communityId), JSON.stringify(next));
  }
  return next;
}

export function archiveCurrentSeason(
  communityId: string,
  nowMs = Date.now(),
): SeasonStore {
  const existing = readSeasonStore(communityId, nowMs);
  if (!existing.current) return existing;
  const archived = existing.archived.some((item) => item.id === existing.current!.id)
    ? existing.archived
    : [existing.current, ...existing.archived];
  const next: SeasonStore = { current: null, archived };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(storageKey(communityId), JSON.stringify(next));
  }
  return next;
}
