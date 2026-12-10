"use client";

import { useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import {
  deleteProposalTemplate,
  extractTemplateTokens,
  readProposalTemplates,
  saveProposalTemplate,
  validateProposalTemplateInput,
  type ProposalTemplate,
} from "@/lib/proposal-templates";

export function CommunityProposalTemplatesSettings({
  communityId,
  allowed,
}: {
  communityId: string;
  allowed: boolean;
}) {
  const [templates, setTemplates] = useState<ProposalTemplate[]>(() =>
    readProposalTemplates(communityId),
  );
  const [name, setName] = useState("");
  const [cadence, setCadence] = useState("Monthly");
  const [titleTemplate, setTitleTemplate] = useState("");
  const [summaryTemplate, setSummaryTemplate] = useState("");
  const [bodyTemplate, setBodyTemplate] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!allowed) return null;

  function handleSave() {
    const validationError = validateProposalTemplateInput({
      name,
      cadence,
      titleTemplate,
      summaryTemplate,
      bodyTemplate,
      actionNote,
    });
    if (validationError) {
      setError(validationError);
      setStatus(null);
      return;
    }

    const created = saveProposalTemplate(communityId, {
      name,
      cadence,
      titleTemplate,
      summaryTemplate,
      bodyTemplate,
      actionNote,
    });
    setTemplates(readProposalTemplates(communityId));
    setName("");
    setTitleTemplate("");
    setSummaryTemplate("");
    setBodyTemplate("");
    setActionNote("");
    setError(null);
    setStatus(`Saved template "${created.name}".`);
  }

  function handleDelete(templateId: string) {
    const next = deleteProposalTemplate(communityId, templateId);
    setTemplates(next);
    setStatus("Template removed.");
  }

  return (
    <section
      aria-labelledby="proposal-templates-heading"
      className="mt-8 rounded-xl border border-slate-800 bg-[#151b2b] p-5"
    >
      <h2
        id="proposal-templates-heading"
        className="text-lg font-semibold text-slate-100"
      >
        Recurring proposal templates
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        Create reusable stipend or ops skeletons using placeholder tokens such as{" "}
        <code className="font-mono text-slate-300">{"{{month}}"}</code> or{" "}
        <code className="font-mono text-slate-300">{"{{quarter}}"}</code>.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="tpl-name"
            className="block text-xs font-medium text-slate-300"
          >
            Template name
          </label>
          <input
            id="tpl-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Monthly Core Stipends"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          />
        </div>
        <div>
          <label
            htmlFor="tpl-cadence"
            className="block text-xs font-medium text-slate-300"
          >
            Cadence
          </label>
          <select
            id="tpl-cadence"
            value={cadence}
            onChange={(e) => setCadence(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
          >
            <option value="Monthly">Monthly</option>
            <option value="Quarterly">Quarterly</option>
            <option value="Bi-weekly">Bi-weekly</option>
            <option value="Custom">Custom</option>
          </select>
        </div>
      </div>

      <label
        htmlFor="tpl-title"
        className="mt-3 block text-xs font-medium text-slate-300"
      >
        Title template
      </label>
      <input
        id="tpl-title"
        value={titleTemplate}
        onChange={(e) => setTitleTemplate(e.target.value)}
        placeholder="Ops Stipend - {{month}}"
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

      <label
        htmlFor="tpl-summary"
        className="mt-3 block text-xs font-medium text-slate-300"
      >
        Summary template
      </label>
      <input
        id="tpl-summary"
        value={summaryTemplate}
        onChange={(e) => setSummaryTemplate(e.target.value)}
        placeholder="Disburse recurring {{month}} stipend."
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

      <label
        htmlFor="tpl-body"
        className="mt-3 block text-xs font-medium text-slate-300"
      >
        Body template
      </label>
      <textarea
        id="tpl-body"
        rows={3}
        value={bodyTemplate}
        onChange={(e) => setBodyTemplate(e.target.value)}
        placeholder="Period: {{month}}&#10;Deliverables and allocation..."
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

      <label
        htmlFor="tpl-action"
        className="mt-3 block text-xs font-medium text-slate-300"
      >
        Action skeleton <span className="text-slate-500">(optional)</span>
      </label>
      <input
        id="tpl-action"
        value={actionNote}
        onChange={(e) => setActionNote(e.target.value)}
        placeholder="Transfer {{amount}} USDC to ops multisig"
        className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100"
      />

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

      <AppButton
        type="button"
        tone="secondary"
        className="mt-4"
        onClick={handleSave}
      >
        Save template
      </AppButton>

      {templates.length > 0 && (
        <div className="mt-5 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Saved templates ({templates.length})
          </h3>
          <ul className="mt-2 space-y-2">
            {templates.map((tpl) => {
              const tokens = extractTemplateTokens(tpl);
              return (
                <li
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f19] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-200">
                      {tpl.name}{" "}
                      <span className="text-slate-500">({tpl.cadence})</span>
                    </p>
                    <p className="text-slate-400">{tpl.titleTemplate}</p>
                    {tokens.length > 0 && (
                      <p className="text-slate-500">
                        Tokens: {tokens.map((t) => `{{${t}}}`).join(", ")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(tpl.id)}
                    aria-label={`Delete template ${tpl.name}`}
                    className="rounded border border-rose-800/60 px-2 py-1 text-xs text-rose-300 hover:bg-rose-950/40"
                  >
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
