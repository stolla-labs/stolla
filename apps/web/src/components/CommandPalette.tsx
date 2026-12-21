"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import type { Community } from "@/lib/community/types";
import { useCommunityWatchlist } from "@/hooks/useCommunityWatchlist";
import { getStoredProposalIdsFor } from "@/lib/contracts";
import { loadProposalIndex } from "@/lib/proposal-index/load";
import type { ProposalIndexSnapshot } from "@/lib/proposal-index/types";
import { proposalTitle } from "@/lib/proposal-metadata/parse";
import { truncateMiddle } from "@/lib/truncate";

type Result = { key: string; label: string; detail: string; href: string; search: string };
const HEX_ID = /^[0-9a-f]{64}$/i;

function resultsFor(
  communities: Community[],
  watchedIds: Set<string>,
  snapshot: ProposalIndexSnapshot | null,
): Result[] {
  const valid = communities.filter(({ record }) => HEX_ID.test(record.id));
  const ordered = [...valid].sort(
    (a, b) => Number(watchedIds.has(b.record.id)) - Number(watchedIds.has(a.record.id)),
  );
  const results: Result[] = ordered.map(({ record, metadata }) => {
    const label = metadata?.name ?? `Community ${truncateMiddle(record.id)}`;
    return {
      key: `community:${record.id}`,
      label,
      detail: watchedIds.has(record.id) ? "Watched community" : "Community",
      href: `/communities/${record.id}`,
      search: `${label} ${record.id}`.toLocaleLowerCase(),
    };
  });

  for (const { record, metadata } of ordered) {
    const indexed = snapshot?.records
      .filter((entry) => entry.governorContractId === record.governorContract)
      .map((entry) => ({
        id: entry.proposalId,
        description: entry.events.find((event) => event.name === "ProposalCreated")?.description,
        ledger: entry.events.find((event) => event.name === "ProposalCreated")?.ledger ?? 0,
      }))
      .sort((a, b) => b.ledger - a.ledger) ?? [];
    let storedIds: string[] = [];
    try {
      storedIds = getStoredProposalIdsFor(record.governorContract);
    } catch {
      // Browser storage can be unavailable; public index results still work.
    }
    const cached = storedIds.map((id) => ({
      id,
      description: undefined as string | undefined,
      ledger: 0,
    }));
    const unique = new Map<string, (typeof indexed)[number]>();
    for (const proposal of [...indexed, ...cached]) {
      if (!HEX_ID.test(proposal.id)) continue;
      const id = proposal.id.toLowerCase();
      const previous = unique.get(id);
      if (!previous || (!previous.description && proposal.description)) unique.set(id, proposal);
    }
    for (const proposal of [...unique.values()].slice(0, 10)) {
      const communityName = metadata?.name ?? `Community ${truncateMiddle(record.id)}`;
      const label = proposal.description
        ? (proposalTitle(proposal.description) ?? proposal.description.trim().split("\n")[0]) || `Proposal ${truncateMiddle(proposal.id)}`
        : `Proposal ${truncateMiddle(proposal.id)}`;
      results.push({
        key: `proposal:${record.id}:${proposal.id}`,
        label,
        detail: `Proposal in ${communityName}`,
        href: `/communities/${record.id}/proposals/${proposal.id}`,
        search: `${label} ${communityName} ${proposal.id}`.toLocaleLowerCase(),
      });
    }
  }
  return results;
}

export function CommandPalette() {
  const registry = useCommunityRegistry();
  const watchlist = useCommunityWatchlist();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [snapshot, setSnapshot] = useState<ProposalIndexSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
    triggerRef.current?.focus();
  }, []);
  const show = useCallback(() => {
    setLoading(true);
    setError(false);
    setCommunities([]);
    setSnapshot(null);
    setOpen(true);
  }, []);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) close();
        else show();
      }
    };
    document.addEventListener("keydown", onShortcut);
    return () => document.removeEventListener("keydown", onShortcut);
  }, [close, open, show]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [close, open]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const all: Community[] = [];
        let cursor: number | null = null;
        for (let pageNumber = 0; pageNumber < 20; pageNumber += 1) {
          const page = await registry.list(cursor, 50);
          if (!current) return;
          all.push(...page.communities);
          if (page.nextCursor === null) break;
          if (page.nextCursor === cursor) throw new Error("Invalid registry cursor");
          cursor = page.nextCursor;
        }
        const index = await loadProposalIndex();
        if (!current) return;
        setCommunities([...new Map(all.map((item) => [item.record.id, item])).values()]);
        setSnapshot(index.status === "ok" || index.status === "empty" ? index.snapshot : null);
      } catch {
        if (current) setError(true);
      } finally {
        if (current) setLoading(false);
      }
    };
    void load();
    return () => { current = false; };
  }, [open, registry]);

  const watchedIds = useMemo(
    () => new Set(watchlist.entries.map((entry) => entry.communityId)),
    [watchlist.entries],
  );
  const results = useMemo(
    () => resultsFor(communities, watchedIds, snapshot),
    [communities, watchedIds, snapshot],
  );
  const matches = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return search ? results.filter((result) => result.search.includes(search)) : results;
  }, [results, query]);
  const selected = matches[Math.min(active, matches.length - 1)];

  const navigate = (result: Result) => {
    close();
    router.push(result.href);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="min-h-10 rounded-lg border border-shell-border bg-slate-900/70 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
      >
        Search <span className="hidden text-xs text-shell-muted lg:inline">⌘/Ctrl K</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/70 px-4 pt-[12vh]" onMouseDown={(event) => {
          if (event.target === event.currentTarget) close();
        }}>
          <div role="dialog" aria-modal="true" aria-label="Search communities and proposals" onKeyDown={(event) => {
            if (event.key === "Tab") {
              event.preventDefault();
              inputRef.current?.focus();
            }
          }} className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
            <label htmlFor={`${listId}-input`} className="sr-only">Search communities and proposals</label>
            <input
              ref={inputRef}
              id={`${listId}-input`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={selected ? `${listId}-${matches.indexOf(selected)}` : undefined}
              value={query}
              onChange={(event) => { setQuery(event.target.value); setActive(0); }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((index) => matches.length
                    ? (Math.min(index, matches.length - 1) + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length
                    : 0);
                } else if (event.key === "Enter" && selected) {
                  event.preventDefault();
                  navigate(selected);
                }
              }}
              placeholder="Search communities or proposals"
              className="min-h-11 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400"
            />
            <div id={listId} role="listbox" aria-label="Search results" className="mt-3 max-h-80 overflow-y-auto">
              {matches.map((result, index) => (
                <div
                  key={result.key}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={result === selected}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => navigate(result)}
                  className="cursor-pointer rounded-lg px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 aria-selected:bg-indigo-950"
                >
                  <span className="block truncate">{result.label}</span>
                  <span className="block truncate text-xs text-shell-muted">{result.detail}</span>
                </div>
              ))}
            </div>
            {loading && <p role="status" className="p-3 text-sm text-slate-400">Loading communities and proposals…</p>}
            {!loading && error && <p role="alert" className="p-3 text-sm text-rose-300">Communities could not be loaded.</p>}
            {!loading && !error && matches.length === 0 && <p className="p-3 text-sm text-slate-400">No results found.</p>}
          </div>
        </div>
      )}
    </>
  );
}
