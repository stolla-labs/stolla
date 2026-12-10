import { PROPOSAL_METADATA_LIMITS } from "@/lib/proposal-metadata";
import type {
  ProposalCoAuthor,
  ProposalMetadataDraft,
  ProposalMetadataErrors,
  ProposalMetadataField,
} from "@/lib/proposal-metadata";

export function ProposalMetadataFields({
  value,
  errors,
  supersedesCaution = null,
  onChange,
  onCoAuthorsChange,
}: {
  value: ProposalMetadataDraft;
  errors: ProposalMetadataErrors;
  /**
   * A doubt about the supersede link that must not block submission — an id
   * no loaded proposal has, which with partial history is not the same thing
   * as an id that does not exist.
   */
  supersedesCaution?: string | null;
  onChange: (field: ProposalMetadataField, value: string) => void;
  onCoAuthorsChange?: (coAuthors: ProposalCoAuthor[]) => void;
}) {
  const coAuthors = value.coAuthors ?? [];

  function handleAddCoAuthor() {
    if (!onCoAuthorsChange || coAuthors.length >= PROPOSAL_METADATA_LIMITS.coAuthors) {
      return;
    }
    onCoAuthorsChange([...coAuthors, { address: "", label: null }]);
  }

  function handleUpdateCoAuthor(
    index: number,
    patch: Partial<ProposalCoAuthor>,
  ) {
    if (!onCoAuthorsChange) return;
    onCoAuthorsChange(
      coAuthors.map((entry, idx) =>
        idx === index ? { ...entry, ...patch } : entry,
      ),
    );
  }

  function handleRemoveCoAuthor(index: number) {
    if (!onCoAuthorsChange) return;
    onCoAuthorsChange(coAuthors.filter((_, idx) => idx !== index));
  }
  return (
    <div className="mt-3 grid gap-4">
      <ProposalField
        id="proposal-title"
        label="Title"
        help="A concise decision title shown in proposal lists."
        value={value.title}
        error={errors.title}
        maxLength={PROPOSAL_METADATA_LIMITS.title}
        onChange={(next) => onChange("title", next)}
      />
      <ProposalField
        id="proposal-summary"
        label="Summary"
        help="One short explanation of the requested decision."
        value={value.summary}
        error={errors.summary}
        maxLength={PROPOSAL_METADATA_LIMITS.summary}
        multiline
        rows={2}
        onChange={(next) => onChange("summary", next)}
      />
      <ProposalField
        id="proposal-body"
        label="Body"
        help="Describe the motivation, execution plan, and expected outcome."
        value={value.body}
        error={errors.body}
        maxLength={PROPOSAL_METADATA_LIMITS.body}
        multiline
        rows={6}
        onChange={(next) => onChange("body", next)}
      />
      <ProposalField
        id="proposal-discussion-url"
        label="Discussion link"
        optional
        help="Optional HTTPS link to the public discussion."
        value={value.discussionUrl ?? ""}
        error={errors.discussionUrl}
        maxLength={PROPOSAL_METADATA_LIMITS.discussionUrl}
        inputMode="url"
        placeholder="https://forum.example.org/t/proposal"
        onChange={(next) => onChange("discussionUrl", next)}
      />
      <ProposalField
        id="proposal-supersedes"
        label="Replaces proposal"
        optional
        help="Optional id of the proposal this one replaces. Both proposals then say so."
        value={value.supersedes ?? ""}
        error={errors.supersedes}
        maxLength={PROPOSAL_METADATA_LIMITS.supersedes}
        placeholder="64-character proposal id"
        onChange={(next) => onChange("supersedes", next)}
      />
      {supersedesCaution && !errors.supersedes && (
        <p role="status" className="-mt-2 text-xs text-amber-200" data-testid="supersedes-caution">
          {supersedesCaution}
        </p>
      )}
      {onCoAuthorsChange && (
        <div className="rounded-lg border border-slate-800 bg-[#0b0f19]/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm text-slate-300">
                Co-authors <span className="text-slate-400">(optional)</span>
              </p>
              <p className="text-xs text-slate-400">
                Credit working group contributors without granting on-chain proposer rights (max{" "}
                {PROPOSAL_METADATA_LIMITS.coAuthors}).
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddCoAuthor}
              disabled={coAuthors.length >= PROPOSAL_METADATA_LIMITS.coAuthors}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add co-author
            </button>
          </div>
          {coAuthors.length > 0 && (
            <div className="mt-3 space-y-2.5">
              {coAuthors.map((entry, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 sm:grid-cols-[1fr_0.7fr_auto]"
                >
                  <input
                    aria-label={`Co-author ${idx + 1} address`}
                    value={entry.address}
                    onChange={(event) =>
                      handleUpdateCoAuthor(idx, { address: event.target.value })
                    }
                    placeholder="Stellar address (G...)"
                    className="input-field box-border w-full min-w-0 rounded-lg border bg-[#0b0f19] px-3 py-1.5 font-mono text-xs text-slate-100"
                  />
                  <input
                    aria-label={`Co-author ${idx + 1} label`}
                    value={entry.label ?? ""}
                    maxLength={PROPOSAL_METADATA_LIMITS.coAuthorLabel}
                    onChange={(event) =>
                      handleUpdateCoAuthor(idx, {
                        label: event.target.value || null,
                      })
                    }
                    placeholder="Role or name (optional)"
                    className="input-field box-border w-full min-w-0 rounded-lg border bg-[#0b0f19] px-3 py-1.5 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    aria-label={`Remove co-author ${idx + 1}`}
                    onClick={() => handleRemoveCoAuthor(idx)}
                    className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          {errors.coAuthors && (
            <p role="alert" className="mt-2 text-xs text-rose-300">
              {errors.coAuthors}
            </p>
          )}
        </div>
      )}
      {errors.envelope && (
        <p role="alert" className="text-xs text-rose-300">
          {errors.envelope}
        </p>
      )}
    </div>
  );
}

function ProposalField({
  id,
  label,
  optional = false,
  help,
  value,
  error,
  maxLength,
  multiline = false,
  rows,
  inputMode,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  optional?: boolean;
  help: string;
  value: string;
  error?: string;
  maxLength: number;
  multiline?: boolean;
  rows?: number;
  inputMode?: "url";
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const describedBy = `${id}-help${error ? ` ${id}-error` : ""}`;
  const className =
    "input-field mt-1 box-border w-full min-w-0 rounded-lg border bg-[#0b0f19] px-3 py-2 text-sm text-slate-100";
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-slate-300">
        {label}{" "}
        <span className="text-slate-400">
          ({optional ? "optional" : "required"})
        </span>
      </label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          rows={rows}
          required={!optional}
          maxLength={maxLength}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error)}
          className={`${className} resize-y`}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          value={value}
          required={!optional}
          maxLength={maxLength}
          inputMode={inputMode}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error)}
          className={className}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <div className="mt-1 flex items-start justify-between gap-3 text-xs">
        <p id={`${id}-help`} className="text-slate-400">
          {help}
        </p>
        <span className="shrink-0 text-slate-500" aria-label={`${label} character count`}>
          {Array.from(value).length}/{maxLength}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
