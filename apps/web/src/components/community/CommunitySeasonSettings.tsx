"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  archiveCurrentSeason,
  evaluateSeasonWindow,
  readSeasonStore,
  saveSeason,
  type SeasonStore,
} from "@/lib/community/season";

export function CommunitySeasonSettings({
  communityId,
  allowed,
}: {
  communityId: string;
  allowed: boolean;
}) {
  const [store, setStore] = useState<SeasonStore>(() => readSeasonStore(communityId));
  const [name, setName] = useState(store.current?.name ?? "");
  const [startDate, setStartDate] = useState(store.current?.startDate ?? "");
  const [endDate, setEndDate] = useState(store.current?.endDate ?? "");
  const [tag, setTag] = useState(store.current?.tag ?? "");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!allowed) return null;

  const activeWindow = evaluateSeasonWindow(store.current);

  function handleSave() {
    setError(null);
    setStatus(null);
    try {
      const next = saveSeason(communityId, { name, startDate, endDate, tag });
      setStore(next);
      setStatus(`Saved governance season "${next.current?.name ?? ""}".`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save season.");
    }
  }

  function handleArchive() {
    const next = archiveCurrentSeason(communityId);
    setStore(next);
    setName("");
    setStartDate("");
    setEndDate("");
    setTag("");
    setError(null);
    setStatus("Current season archived.");
  }

  return (
    <section
      aria-labelledby="season-settings-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2 id="season-settings-heading" className="text-lg font-semibold text-slate-100">
        Governance season
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Define an active season banner shown on community pages during the configured window (owners can preview upcoming seasons early).
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="season-name" className="block text-xs font-medium text-slate-300">
            Season name
          </label>
          <input
            id="season-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Season 3: Ecosystem Grants"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
        </div>
        <div>
          <label htmlFor="season-start" className="block text-xs font-medium text-slate-300">
            Start date
          </label>
          <input
            id="season-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
        </div>
        <div>
          <label htmlFor="season-end" className="block text-xs font-medium text-slate-300">
            End date
          </label>
          <input
            id="season-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="season-tag" className="block text-xs font-medium text-slate-300">
            Proposal keyword filter <span className="text-slate-500">(optional)</span>
          </label>
          <input
            id="season-tag"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="S3"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
        </div>
      </div>

      {store.current && (
        <p className="mt-3 text-xs text-slate-400">
          Current configured season: <strong className="text-slate-200">{store.current.name}</strong> ({activeWindow.status}).
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="mt-3 text-xs text-emerald-300">
          {status}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <AppButton type="button" tone="secondary" onClick={handleSave}>
          Save season
        </AppButton>
        {store.current && (
          <AppButton type="button" tone="secondary" onClick={handleArchive}>
            Archive current season
          </AppButton>
        )}
      </div>

      {store.archived.length > 0 && (
        <div className="mt-5 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Past seasons ({store.archived.length})
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
            {store.archived.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f19] px-3 py-2"
              >
                <span className="font-medium text-slate-200">{item.name}</span>
                <span className="font-mono text-slate-400">
                  {item.startDate} to {item.endDate}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
