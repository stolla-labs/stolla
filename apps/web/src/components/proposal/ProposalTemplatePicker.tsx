"use client";

import { useMemo, useState } from "react";
import type { ProposalMetadataDraft } from "@/lib/proposal-metadata";
import {
  BUILTIN_PROPOSAL_TEMPLATES,
  extractTemplateTokens,
  findUnresolvedTemplateTokens,
  readProposalTemplates,
  resolveProposalTemplate,
  type ProposalTemplate,
} from "@/lib/proposal-templates";

export function ProposalTemplatePicker({
  scopeId,
  currentDraft,
  onApplyTemplate,
}: {
  scopeId: string;
  currentDraft: ProposalMetadataDraft;
  onApplyTemplate: (draft: ProposalMetadataDraft) => void;
}) {
  const customTemplates = useMemo<ProposalTemplate[]>(
    () => readProposalTemplates(scopeId),
    [scopeId],
  );
  const allTemplates = useMemo<ProposalTemplate[]>(
    () => [...customTemplates, ...BUILTIN_PROPOSAL_TEMPLATES],
    [customTemplates],
  );

  const [selectedId, setSelectedId] = useState<string>(
    allTemplates[0]?.id ?? "",
  );
  const [variables, setVariables] = useState<Record<string, string>>({});

  const selectedTemplate =
    allTemplates.find((tpl) => tpl.id === selectedId) ?? null;
  const requiredTokens = useMemo(
    () => (selectedTemplate ? extractTemplateTokens(selectedTemplate) : []),
    [selectedTemplate],
  );
  const unresolvedInDraft = useMemo(
    () => findUnresolvedTemplateTokens(currentDraft),
    [currentDraft],
  );

  function handleApply() {
    if (!selectedTemplate) return;
    const { draft } = resolveProposalTemplate(selectedTemplate, variables);
    onApplyTemplate(draft);
  }

  return (
    <div className="mb-4 rounded-lg border border-slate-800 bg-[#0b0f19]/70 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <label
            htmlFor={`template-select-${scopeId}`}
            className="block text-xs font-medium text-slate-300"
          >
            Use recurring template
          </label>
          <select
            id={`template-select-${scopeId}`}
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-xs text-slate-100"
          >
            {allTemplates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.cadence})
              </option>
            ))}
          </select>
        </div>
        {requiredTokens.map((token) => (
          <div key={token} className="w-36">
            <label
              htmlFor={`tpl-var-${token}`}
              className="block text-xs text-slate-400"
            >
              {token}
            </label>
            <input
              id={`tpl-var-${token}`}
              value={variables[token] ?? ""}
              onChange={(e) =>
                setVariables((prev) => ({ ...prev, [token]: e.target.value }))
              }
              placeholder={`{{${token}}}`}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-xs text-slate-100"
            />
          </div>
        ))}
        <button
          type="button"
          onClick={handleApply}
          disabled={!selectedTemplate}
          className="rounded-lg border border-indigo-500/50 bg-indigo-950/40 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-900/50 disabled:opacity-50"
        >
          Use template
        </button>
      </div>
      {unresolvedInDraft.length > 0 && (
        <p role="status" className="mt-2 text-xs text-amber-300">
          Unresolved template placeholders in draft:{" "}
          {unresolvedInDraft.map((t) => `{{${t}}}`).join(", ")}. Replace them before submitting on-chain.
        </p>
      )}
    </div>
  );
}
