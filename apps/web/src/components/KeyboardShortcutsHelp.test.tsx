/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { KeyboardShortcutsHelp } from "./KeyboardShortcutsHelp";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

describe("KeyboardShortcutsHelp", () => {
  it("opens the cheat sheet dialog from the trigger button and closes on Escape", () => {
    const container = document.createElement("div");
    const root = createRoot(container);

    act(() => {
      root.render(<KeyboardShortcutsHelp />);
    });

    const trigger = container.querySelector('button[aria-label="Keyboard shortcuts"]') as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => {
      trigger.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain("Go to Communities");
    expect(dialog?.textContent).toContain("Focus vote actions");

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    act(() => {
      root.unmount();
    });
  });
});
