"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GOVERNANCE_SHORTCUTS,
  createShortcutHandler,
} from "@/lib/keyboardShortcuts";

export function KeyboardShortcutsHelp() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const isOpenRef = useRef(isOpen);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      closeButtonRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const controller = createShortcutHandler({
      isHelpOpen: () => isOpenRef.current,
      onNavigate: (href, msg) => {
        setAnnouncement(msg);
        router.push(href);
      },
      onFocusVote: (msg) => {
        const voteTarget = document.querySelector<HTMLElement>(
          '[data-testid="vote-actions"] button, [data-vote-actions] button, #vote-actions button',
        );
        if (voteTarget) {
          voteTarget.focus();
          setAnnouncement(msg);
        }
      },
      onToggleHelp: () => setIsOpen((prev) => !prev),
      onCloseHelp: () => {
        setIsOpen(false);
        triggerRef.current?.focus();
      },
    });

    const listener = (event: KeyboardEvent) => {
      controller.handleKeyDown(event);
    };

    window.addEventListener("keydown", listener);
    return () => {
      window.removeEventListener("keydown", listener);
      controller.dispose();
    };
  }, [router]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Keyboard shortcuts"
        aria-expanded={isOpen}
        title="Keyboard shortcuts (?)"
        className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/80 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white sm:inline-flex"
      >
        ?
      </button>

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={() => {
            setIsOpen(false);
            triggerRef.current?.focus();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="keyboard-shortcuts-title"
            className="w-full max-w-md rounded-xl border border-slate-700 bg-[#0f1624] p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2
                id="keyboard-shortcuts-title"
                className="text-base font-semibold text-white"
              >
                Keyboard Shortcuts
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Close keyboard shortcuts"
                className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                Esc
              </button>
            </div>

            <ul className="space-y-2.5">
              {GOVERNANCE_SHORTCUTS.map((shortcut) => (
                <li
                  key={shortcut.id}
                  className="flex items-center justify-between gap-4 border-b border-slate-800/80 pb-2 text-sm last:border-0 last:pb-0"
                >
                  <span className="text-slate-300">{shortcut.description}</span>
                  <kbd className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-200">
                    {shortcut.label}
                  </kbd>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
