import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  PROPOSE_COOLDOWN_MS,
  useProposeCooldown,
} from "@/hooks/useProposeCooldown";

describe("useProposeCooldown", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays active for the short cooldown window, then releases", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useProposeCooldown(PROPOSE_COOLDOWN_MS));

    expect(result.current.isActive).toBe(false);
    expect(result.current.isActiveRef.current).toBe(false);

    act(() => {
      result.current.start();
    });

    expect(result.current.isActive).toBe(true);
    expect(result.current.isActiveRef.current).toBe(true);

    act(() => {
      vi.advanceTimersByTime(PROPOSE_COOLDOWN_MS - 1);
    });
    expect(result.current.isActive).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.isActive).toBe(false);
    expect(result.current.isActiveRef.current).toBe(false);
  });

  it("restarts the window when start is called again", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useProposeCooldown(1_000));

    act(() => {
      result.current.start();
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    act(() => {
      result.current.start();
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(result.current.isActive).toBe(true);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.isActive).toBe(false);
  });
});
