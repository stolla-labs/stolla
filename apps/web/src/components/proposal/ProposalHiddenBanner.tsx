import { truncateMiddle } from "@/lib/truncate";
import type { HiddenProposalRecord } from "@/lib/proposals/hidden";

export function ProposalHiddenBanner({
  record,
  canModerate,
  onUnhide,
}: {
  record: HiddenProposalRecord;
  canModerate?: boolean;
  onUnhide?: () => void;
}) {
  return (
    <section
      role="status"
      aria-label="Hidden proposal notice"
      className="mt-4 rounded-xl border border-amber-700/60 bg-amber-950/30 p-4 text-sm text-amber-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">Hidden by owner</p>
        {canModerate && onUnhide && (
          <button
            type="button"
            onClick={onUnhide}
            className="rounded-lg border border-amber-600/70 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-900/50"
          >
            Unhide proposal
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-amber-200/90">
        This proposal is hidden from default community lists by owner{" "}
        <span className="font-mono" title={record.hiddenBy}>
          {truncateMiddle(record.hiddenBy, 6, 4)}
        </span>{" "}
        on {record.hiddenAt.slice(0, 10)}. On-chain proposal records remain accessible via direct URL.
      </p>
      {record.reason && (
        <p className="mt-1 text-xs text-amber-200/80">Reason: {record.reason}</p>
      )}
    </section>
  );
}
