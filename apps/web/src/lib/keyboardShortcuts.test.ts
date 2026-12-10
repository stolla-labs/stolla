import { describe, expect, it, vi } from "vitest";
import {
  GOVERNANCE_SHORTCUTS,
  createShortcutHandler,
  isEditableTarget,
} from "./keyboardShortcuts";

describe("keyboardShortcuts", () => {
  it("ignores shortcuts when typing inside input, textarea, select, or contentEditable", () => {
    expect(isEditableTarget({ tagName: "INPUT" })).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" })).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: "BUTTON" })).toBe(false);

    const onNavigate = vi.fn();
    const onFocusVote = vi.fn();
    const onToggleHelp = vi.fn();
    const handler = createShortcutHandler({
      onNavigate,
      onFocusVote,
      onToggleHelp,
      onCloseHelp: vi.fn(),
      isHelpOpen: () => false,
    });

    expect(
      handler.handleKeyDown({ key: "?", target: { tagName: "INPUT" } }),
    ).toBe(false);
    expect(
      handler.handleKeyDown({ key: "v", target: { tagName: "TEXTAREA" } }),
    ).toBe(false);
    expect(onToggleHelp).not.toHaveBeenCalled();
    expect(onFocusVote).not.toHaveBeenCalled();
  });

  it("ignores shortcuts when modifier keys are pressed", () => {
    const onToggleHelp = vi.fn();
    const handler = createShortcutHandler({
      onNavigate: vi.fn(),
      onFocusVote: vi.fn(),
      onToggleHelp,
      onCloseHelp: vi.fn(),
      isHelpOpen: () => false,
    });

    expect(
      handler.handleKeyDown({
        key: "?",
        ctrlKey: true,
        target: { tagName: "BODY" },
      }),
    ).toBe(false);
    expect(onToggleHelp).not.toHaveBeenCalled();
  });

  it("handles two-key navigation sequences, focus vote, cheat sheet toggle, and Escape", () => {
    const onNavigate = vi.fn();
    const onFocusVote = vi.fn();
    const onToggleHelp = vi.fn();
    const onCloseHelp = vi.fn();
    let helpOpen = false;

    const handler = createShortcutHandler({
      onNavigate,
      onFocusVote,
      onToggleHelp: () => {
        helpOpen = !helpOpen;
        onToggleHelp();
      },
      onCloseHelp: () => {
        helpOpen = false;
        onCloseHelp();
      },
      isHelpOpen: () => helpOpen,
    });

    handler.handleKeyDown({ key: "g", target: { tagName: "BODY" } });
    expect(handler.handleKeyDown({ key: "c", target: { tagName: "BODY" } })).toBe(true);
    expect(onNavigate).toHaveBeenCalledWith("/communities", "Navigating to Communities");

    handler.handleKeyDown({ key: "g", target: { tagName: "BODY" } });
    expect(handler.handleKeyDown({ key: "a", target: { tagName: "BODY" } })).toBe(true);
    expect(onNavigate).toHaveBeenCalledWith("/activity", "Navigating to Your Activity");

    expect(handler.handleKeyDown({ key: "v", target: { tagName: "BODY" } })).toBe(true);
    expect(onFocusVote).toHaveBeenCalledWith("Focused vote actions");

    expect(handler.handleKeyDown({ key: "?", target: { tagName: "BODY" } })).toBe(true);
    expect(onToggleHelp).toHaveBeenCalledTimes(1);

    expect(handler.handleKeyDown({ key: "Escape", target: { tagName: "BODY" } })).toBe(true);
    expect(onCloseHelp).toHaveBeenCalledTimes(1);
    expect(GOVERNANCE_SHORTCUTS.length).toBeGreaterThanOrEqual(5);
  });
});
