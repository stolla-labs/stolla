import { coAuthorsOf, parseProposalDescription } from "@/lib/proposal-metadata";
import { truncateMiddle } from "@/lib/truncate";

export function ProposalMetadataDisplay({ description }: { description: string }) {
  const parsed = parseProposalDescription(description);
  if (parsed.kind === "legacy") {
    return (
      <section aria-labelledby="proposal-description-heading">
        <h2 id="proposal-description-heading" className="font-semibold text-slate-100">
          Description
        </h2>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-300">
          {parsed.raw.trim() || "Description unavailable"}
        </p>
        <p className="mt-3 text-xs text-slate-500">Legacy proposal format</p>
      </section>
    );
  }

  const { metadata } = parsed;
  const coAuthors = coAuthorsOf(metadata);

  return (
    <section aria-labelledby="proposal-description-heading">
      <h2 id="proposal-description-heading" className="text-xl font-semibold text-slate-100">
        {metadata.title}
      </h2>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm font-medium text-slate-300">
        {metadata.summary}
      </p>
      <div className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-400">
        {metadata.body}
      </div>
      {coAuthors.length > 0 && (
        <div
          className="mt-4 rounded-lg border border-slate-800 bg-[#0b0f19] p-3"
          aria-label="Proposal co-authors"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Co-authors
          </p>
          <ul className="mt-2 space-y-1 text-xs text-slate-300">
            {coAuthors.map((entry) => (
              <li key={entry.address} className="flex flex-wrap items-center gap-2">
                {entry.label && (
                  <span className="font-medium text-slate-200">{entry.label}</span>
                )}
                <span className="font-mono text-slate-400" title={entry.address}>
                  {truncateMiddle(entry.address, 6, 4)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Listed for contributor credit; co-authors do not hold on-chain proposer rights.
          </p>
        </div>
      )}
      {metadata.discussionUrl && (
        <a
          href={metadata.discussionUrl}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-indigo-500/50 px-3 py-2 text-sm font-medium text-indigo-300 hover:bg-indigo-950/50"
        >
          Open discussion
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </section>
  );
}
