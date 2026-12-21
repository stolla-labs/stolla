import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  ACTIVE_POLL_INTERVAL_MS,
  MAX_POLL_BACKOFF_MS,
  nextPollDelay,
  useVisiblePolling,
} from "./useVisiblePolling";

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("useVisiblePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls on the interval while visible and reports the update time", async () => {
    const poll = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisiblePolling({ enabled: true, poll }));

    expect(poll).not.toHaveBeenCalled();
    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(result.current.lastUpdatedAt).toBeInstanceOf(Date);
    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it("does not poll when disabled", async () => {
    const poll = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useVisiblePolling({ enabled: false, poll }));
    await tick(ACTIVE_POLL_INTERVAL_MS * 4);
    expect(poll).not.toHaveBeenCalled();
  });

  it("pauses while the tab is hidden and refreshes immediately when visible again", async () => {
    const poll = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useVisiblePolling({ enabled: true, poll }));

    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);

    act(() => setHidden(true));
    await tick(ACTIVE_POLL_INTERVAL_MS * 10);
    expect(poll).toHaveBeenCalledTimes(1);

    await act(async () => setHidden(false));
    expect(poll).toHaveBeenCalledTimes(2);
    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it("refreshNow refreshes immediately (post-vote)", async () => {
    const poll = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisiblePolling({ enabled: true, poll }));

    let ok = false;
    await act(async () => {
      ok = await result.current.refreshNow();
    });
    expect(ok).toBe(true);
    expect(poll).toHaveBeenCalledTimes(1);
  });

  it("never overlaps requests", async () => {
    let release!: () => void;
    let running = 0;
    let maxRunning = 0;
    const poll = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          running += 1;
          maxRunning = Math.max(maxRunning, running);
          release = () => {
            running -= 1;
            resolve();
          };
        }),
    );
    const { result } = renderHook(() => useVisiblePolling({ enabled: true, poll }));

    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);
    // A vote confirms while a poll is still running: it must wait for it.
    let manual: Promise<boolean>;
    act(() => {
      manual = result.current.refreshNow();
    });
    await tick(ACTIVE_POLL_INTERVAL_MS * 3);
    expect(poll).toHaveBeenCalledTimes(1);
    await act(async () => release());
    await tick(0);
    expect(poll).toHaveBeenCalledTimes(2);
    await act(async () => release());
    await act(async () => {
      await manual;
    });
    expect(maxRunning).toBe(1);
  });

  it("backs off after failures, flags the failure, and recovers", async () => {
    const poll = vi
      .fn()
      .mockRejectedValueOnce(new Error("rpc"))
      .mockRejectedValueOnce(new Error("rpc"))
      .mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisiblePolling({ enabled: true, poll }));

    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(result.current.failed).toBe(true);
    expect(result.current.lastUpdatedAt).toBeNull();

    await tick(ACTIVE_POLL_INTERVAL_MS); // delay is now doubled
    expect(poll).toHaveBeenCalledTimes(1);
    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(2);

    await tick(ACTIVE_POLL_INTERVAL_MS * 4);
    expect(poll).toHaveBeenCalledTimes(3);
    expect(result.current.failed).toBe(false);
    expect(result.current.lastUpdatedAt).toBeInstanceOf(Date);
  });

  it("caps the backoff delay", () => {
    expect(nextPollDelay(ACTIVE_POLL_INTERVAL_MS, 0)).toBe(ACTIVE_POLL_INTERVAL_MS);
    expect(nextPollDelay(ACTIVE_POLL_INTERVAL_MS, 1)).toBe(ACTIVE_POLL_INTERVAL_MS * 2);
    expect(nextPollDelay(ACTIVE_POLL_INTERVAL_MS, 20)).toBe(MAX_POLL_BACKOFF_MS);
  });

  it("stops polling and removes listeners on unmount or when disabled", async () => {
    const poll = vi.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(
      ({ enabled }) => useVisiblePolling({ enabled, poll }),
      { initialProps: { enabled: true } },
    );
    await tick(ACTIVE_POLL_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);

    rerender({ enabled: false });
    await tick(ACTIVE_POLL_INTERVAL_MS * 3);
    expect(poll).toHaveBeenCalledTimes(1);

    rerender({ enabled: true });
    unmount();
    await tick(ACTIVE_POLL_INTERVAL_MS * 3);
    await act(async () => setHidden(false));
    expect(poll).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
