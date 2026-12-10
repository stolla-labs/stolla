"use client";

import { useEffect, useState } from "react";
import {
  type IncidentPayload,
  type IncidentSeverity,
  dismissIncidentForSession,
  isIncidentDismissed,
  parseIncidentPayload,
} from "@/lib/incidentBanner";

const SEVERITY_STYLES: Record<
  IncidentSeverity,
  { container: string; badge: string; label: string }
> = {
  info: {
    container: "border-sky-800/80 bg-sky-950/60 text-sky-100",
    badge: "bg-sky-500/20 text-sky-200 border-sky-700/80",
    label: "Notice",
  },
  warn: {
    container: "border-amber-800/80 bg-amber-950/60 text-amber-100",
    badge: "bg-amber-500/20 text-amber-200 border-amber-700/80",
    label: "Degraded",
  },
  critical: {
    container: "border-rose-700/80 bg-rose-950/70 text-rose-100",
    badge: "bg-rose-500/20 text-rose-200 border-rose-600/80",
    label: "Incident",
  },
};

interface IncidentBannerProps {
  initialIncident?: IncidentPayload | null;
}

export function IncidentBanner({ initialIncident }: IncidentBannerProps) {
  const [incident, setIncident] = useState<IncidentPayload | null>(() =>
    initialIncident !== undefined
      ? initialIncident
      : parseIncidentPayload(process.env.NEXT_PUBLIC_INCIDENT_BANNER),
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (initialIncident !== undefined) {
      setIncident(initialIncident);
      setDismissed(
        Boolean(
          initialIncident &&
            initialIncident.severity !== "critical" &&
            isIncidentDismissed(initialIncident.id),
        ),
      );
      return;
    }

    const envIncident = parseIncidentPayload(process.env.NEXT_PUBLIC_INCIDENT_BANNER);
    if (envIncident) {
      setIncident(envIncident);
      if (envIncident.severity !== "critical" && isIncidentDismissed(envIncident.id)) {
        setDismissed(true);
      }
      return;
    }

    let cancelled = false;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const parsed = parseIncidentPayload(data.incident);
        if (parsed) {
          setIncident(parsed);
          if (parsed.severity !== "critical" && isIncidentDismissed(parsed.id)) {
            setDismissed(true);
          }
        }
      })
      .catch(() => {
        // Silent fallback: health polling failure should not break guest browsing.
      });

    return () => {
      cancelled = true;
    };
  }, [initialIncident]);

  if (!incident || dismissed) {
    return null;
  }

  const style = SEVERITY_STYLES[incident.severity];

  const handleDismiss = () => {
    setDismissed(true);
    // Critical incidents remain session-only in memory and are not persisted across reloads.
    if (incident.severity !== "critical") {
      dismissIncidentForSession(incident.id);
    }
  };

  return (
    <div
      role={incident.severity === "critical" ? "alert" : "status"}
      aria-live={incident.severity === "critical" ? "assertive" : "polite"}
      data-testid="incident-banner"
      data-severity={incident.severity}
      className={`border-b px-4 py-2.5 text-sm ${style.container}`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span
            className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${style.badge}`}
          >
            {style.label}
          </span>
          <p className="min-w-0 break-words">{incident.message}</p>
          {incident.statusUrl && (
            <a
              href={incident.statusUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
            >
              {incident.statusLabel ?? "Status notes"}
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss incident banner"
          className="shrink-0 rounded px-2 py-1 text-xs font-medium opacity-80 hover:bg-white/10 hover:opacity-100"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
