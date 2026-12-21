"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Short pause after a propose submit so rapid retries cannot reopen the wallet. */
export const PROPOSE_COOLDOWN_MS = 3_000;

export const PROPOSE_COOLDOWN_ANNOUNCEMENT =
  "Create proposal is paused briefly to prevent duplicate submissions. You can try again in a few seconds.";

/**
 * Client-side cooldown for the Create proposal CTA.
 * `isActiveRef` updates synchronously so a second click cannot slip through
 * before React re-renders the disabled button.
 */
export function useProposeCooldown(durationMs = PROPOSE_COOLDOWN_MS) {
  const [isActive, setIsActive] = useState(false);
  const isActiveRef = useRef(false);
  const timeoutRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    isActiveRef.current = true;
    setIsActive(true);
    clearTimer();
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      isActiveRef.current = false;
      setIsActive(false);
    }, durationMs);
  }, [clearTimer, durationMs]);

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  return {
    isActive,
    isActiveRef,
    start,
  };
}
