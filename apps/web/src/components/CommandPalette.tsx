"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "@/context/WalletProvider";
import { useCommunityWatchlist } from "@/hooks/useCommunityWatchlist";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import type { Community } from "@/lib/community/types";
import {
  buildCommandPaletteIndex,
  filterCommandPaletteItems,
} from "@/lib/command-palette";

export function CommandPalette() {
  const router = useRouter();
  const registry = useCommunityRegistry();
  const { address } = useWallet();
  const watchlist = useCommunityWatchlist();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const loadCommunities = useCallback(async () => {
    setLoading(true);
    try {
      const page = await registry.list(null, 30);
      setCommunities(page.communities);
    } catch {
      setCommunities([]);
    } finally {
      setLoading(false);
    }
  }, [registry]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIndex(0);
          }
          return next;
        });
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      void loadCommunities();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCommunities, open]);

  const items = useMemo(
    () =>
      buildCommandPaletteIndex({
        communities,
        watchedCommunities: watchlist.entries.map((entry) => ({
          id: entry.communityId,
          name: entry.name,
        })),
        connected: Boolean(address),
      }),
    [address, communities, watchlist.entries],
  );

  const results = useMemo(
    () => filterCommandPaletteItems(items, query),
    [items, query],
  );

  const clampedIndex =
    results.length > 0 ? Math.min(activeIndex, results.length - 1) : -1;
  const activeOptionId =
    clampedIndex >= 0 ? `${listboxId}-option-${clampedIndex}` : undefined;

  function selectHref(href: string) {
    setOpen(false);
    router.push(href);
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (event.key === "Enter" && clampedIndex >= 0) {
      event.preventDefault();
      selectHref(results[clampedIndex].href);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQuery("");
          setActiveIndex(0);
          setOpen(true);
        }}
        aria-label="Open command palette (Ctrl+K)"
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-slate-100"
      >
        <span>Search</span>
        <kbd className="hidden rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
          Ctrl+K
        </kbd>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          className="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-700 bg-[#151b2b] shadow-2xl">
            <div className="border-b border-slate-800 p-3">
              <input
                ref={inputRef}
                role="combobox"
                aria-expanded="true"
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                aria-autocomplete="list"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Jump to communities, proposals, or pages..."
                className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </div>

            {loading ? (
              <p className="p-4 text-xs text-slate-400">
                Loading communities and proposals…
              </p>
            ) : results.length === 0 ? (
              <p className="p-4 text-xs text-slate-400">
                No matching communities or proposals.
              </p>
            ) : (
              <ul
                id={listboxId}
                role="listbox"
                aria-label="Search results"
                className="max-h-80 overflow-y-auto divide-y divide-slate-800/80 p-2"
              >
                {results.map((item, idx) => {
                  const selected = idx === clampedIndex;
                  return (
                    <li
                      key={item.id}
                      id={`${listboxId}-option-${idx}`}
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectHref(item.href)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                        selected
                          ? "bg-indigo-950/80 text-indigo-100"
                          : "text-slate-200 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{item.title}</p>
                        <p className="truncate text-xs text-slate-400">
                          {item.subtitle}
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                        {item.kind}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex items-center justify-between border-t border-slate-800 px-3 py-2 text-[11px] text-slate-500">
              <span>Use Arrow keys + Enter to navigate</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                Close (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
