"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Default delay between refreshes while the page is visible (about 3 ledgers). */
export const ACTIVE_POLL_INTERVAL_MS = 15_000;
/** Upper bound for the delay after repeated failures. */
export const MAX_POLL_BACKOFF_MS = 120_000;

/**
 * Delay before the next poll: the base interval, doubled for every
 * consecutive failure and capped at {@link MAX_POLL_BACKOFF_MS}.
 */
export function nextPollDelay(intervalMs: number, failures: number): number {
  return Math.min(intervalMs * 2 ** failures, MAX_POLL_BACKOFF_MS);
}

type Options = {
  /** Polling runs only while true (for example, while a proposal is Active). */
  enabled: boolean;
  /** Fetch fresh data. Must throw on failure so the last good data is kept. */
  poll: () => Promise<void>;
  intervalMs?: number;
};

/**
 * Polls `poll` on an interval while `enabled` and the tab is visible.
 *
 * - Requests never overlap: the next one is scheduled only after the previous
 *   settles, and `refreshNow` waits for an in-flight request first.
 * - A hidden tab stops polling; becoming visible refreshes immediately.
 * - Failures back off exponentially; success resets the delay.
 * - Timers and the visibility listener are removed on unmount.
 */
export function useVisiblePolling({
  enabled,
  poll,
  intervalMs = ACTIVE_POLL_INTERVAL_MS,
}: Options) {
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);
  const pollRef = useRef(poll);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const failures = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    pollRef.current = poll;
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** Records data that was loaded outside the polling loop. */
  const markUpdated = useCallback(() => {
    failures.current = 0;
    setFailed(false);
    setLastUpdatedAt(new Date());
  }, []);

  /** Runs one refresh now. Resolves to whether it succeeded. */
  const refreshNow = useCallback(async (): Promise<boolean> => {
    while (inFlight.current) await inFlight.current;
    const request = (async () => {
      try {
        await pollRef.current();
        if (alive.current) markUpdated();
        return true;
      } catch {
        failures.current += 1;
        if (alive.current) setFailed(true);
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = request;
    return request;
  }, [markUpdated]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clear = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const schedule = () => {
      clear();
      if (cancelled || document.hidden) return;
      timer = setTimeout(
        () => void tick(),
        nextPollDelay(intervalMs, failures.current),
      );
    };
    const tick = async () => {
      timer = null;
      if (cancelled || document.hidden) return;
      await refreshNow();
      schedule();
    };
    const onVisibilityChange = () => {
      clear();
      if (!document.hidden) void tick();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    schedule();
    return () => {
      cancelled = true;
      clear();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, intervalMs, refreshNow]);

  return { lastUpdatedAt, failed, refreshNow, markUpdated };
}
