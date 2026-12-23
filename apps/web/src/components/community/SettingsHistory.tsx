"use client";

import { useEffect, useState } from "react";
import type { Update } from "@/lib/community/changes";

export function SettingsHistory({ id }: { id: string }) {
  const [rows, setRows] = useState<Update[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/communities/${id}/changes`, { signal: controller.signal })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => { if (!controller.signal.aborted) setRows(Array.isArray(data) ? data : null); })
      .catch(() => { if (!controller.signal.aborted) setRows(null); });
    return () => controller.abort();
  }, [id]);
  return (
    <section className="mt-6 rounded-xl border border-slate-800 p-4">
      <h2 className="font-semibold">Settings history</h2>
      {rows === undefined ? <p role="status">Loading changes…</p> :
        rows === null ? <p>History unavailable.</p> :
        !rows.length ? <p>No recorded changes.</p> :
        <ol>{rows.map(({ at, actor, changes }) => (
          <li key={at} className="mt-3 break-all text-sm">
            <time>{new Date(at).toISOString()}</time> · {actor}
            {changes.map(({ field, before, after }) => (
              <p key={field}>{field} changed · {before} → {after} characters</p>
            ))}
          </li>
        ))}</ol>}
    </section>
  );
}
