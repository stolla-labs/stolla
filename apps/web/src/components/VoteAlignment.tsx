import type { VoteTotals } from "@/lib/proposal-events/votes";
import { voteAlignment, type VoteAlignmentState } from "@/lib/voteDisplay";

export type VoteAlignmentProps = {
  totals: VoteTotals | null;
  userVote: number | null | undefined;
};

const STATE_STYLES: Record<
  Exclude<VoteAlignmentState, "hidden">,
  { container: string; badge: string; indicator: string }
> = {
  aligned: {
    container: "border-emerald-800/50 bg-emerald-950/25",
    badge: "bg-emerald-900/60 text-emerald-200 border-emerald-700/60",
    indicator: "Aligned",
  },
  divergent: {
    container: "border-slate-700 bg-slate-900/50",
    badge: "bg-slate-800 text-slate-200 border-slate-600",
    indicator: "Minority view",
  },
  tied: {
    container: "border-amber-800/50 bg-amber-950/20",
    badge: "bg-amber-900/50 text-amber-200 border-amber-700/50",
    indicator: "Tied",
  },
  abstained: {
    container: "border-slate-700 bg-slate-900/50",
    badge: "bg-slate-800 text-slate-300 border-slate-600",
    indicator: "Abstained",
  },
  "abstain-only": {
    container: "border-slate-700 bg-slate-900/50",
    badge: "bg-slate-800 text-slate-300 border-slate-600",
    indicator: "No lead yet",
  },
};

/**
 * Neutral indicator comparing a voter's recorded ballot against the current
 * For/Against majority. Stays hidden until totals exist and the voter's
 * choice is known.
 */
export function VoteAlignment({ totals, userVote }: VoteAlignmentProps) {
  const alignment = voteAlignment(totals, userVote);
  if (alignment.state === "hidden") {
    return null;
  }

  const style = STATE_STYLES[alignment.state];

  return (
    <div
      className={`mt-4 rounded-lg border p-3.5 ${style.container}`}
      aria-label={`Vote alignment: ${alignment.label}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Your ballot vs current majority
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badge}`}
        >
          <span>{style.indicator}</span>
          <span aria-hidden="true">-</span>
          <span>{alignment.label}</span>
        </span>
      </div>
      <p className="mt-1.5 text-sm text-slate-300">{alignment.description}</p>
    </div>
  );
}
