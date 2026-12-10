import { isSafeDiscussionUrl, type ProposalMetadataDraft } from "@/lib/proposal-metadata";

export type ProposalTemplate = {
  id: string;
  name: string;
  cadence: string;
  titleTemplate: string;
  summaryTemplate: string;
  bodyTemplate: string;
  discussionUrl: string | null;
  actionNote: string | null;
  createdAt: string;
};

export type ProposalTemplateDraftInput = {
  name: string;
  cadence: string;
  titleTemplate: string;
  summaryTemplate: string;
  bodyTemplate: string;
  discussionUrl?: string | null;
  actionNote?: string | null;
};

export const BUILTIN_PROPOSAL_TEMPLATES: readonly ProposalTemplate[] = [
  {
    id: "builtin-monthly-stipend",
    name: "Monthly Ops Stipend",
    cadence: "Monthly",
    titleTemplate: "Ops & Contributor Stipends - {{month}}",
    summaryTemplate: "Authorize monthly recurring contributor stipends for {{month}}.",
    bodyTemplate:
      "Period: {{month}}\n\nMotivation:\nMaintain predictable community operations and core contributor coverage for {{month}}.\n\nRequested budget:\n{{amount}} USDC",
    discussionUrl: null,
    actionNote: "USDC spend draft: {{amount}} USDC for {{month}} operations",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "builtin-quarterly-budget",
    name: "Quarterly Working Group Budget",
    cadence: "Quarterly",
    titleTemplate: "Working Group Budget Allocation - {{quarter}}",
    summaryTemplate: "Approve working group operating budget for {{quarter}}.",
    bodyTemplate:
      "Cycle: {{quarter}}\n\nScope:\nFund community initiatives, tooling maintenance, and review cycles during {{quarter}}.",
    discussionUrl: null,
    actionNote: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const TOKEN_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;

function storageKey(scopeId: string): string {
  return `stolla:proposal-templates:v1:${scopeId}`;
}

export function extractTemplateTokens(template: Pick<
  ProposalTemplate,
  "titleTemplate" | "summaryTemplate" | "bodyTemplate" | "actionNote"
>): string[] {
  const seen = new Set<string>();
  const fields = [
    template.titleTemplate,
    template.summaryTemplate,
    template.bodyTemplate,
    template.actionNote ?? "",
  ];
  for (const field of fields) {
    let match: RegExpExecArray | null;
    const regex = new RegExp(TOKEN_REGEX.source, "g");
    while ((match = regex.exec(field)) !== null) {
      seen.add(match[1]);
    }
  }
  return Array.from(seen);
}

export function findUnresolvedTemplateTokens(
  draft: Pick<ProposalMetadataDraft, "title" | "summary" | "body">,
): string[] {
  return extractTemplateTokens({
    titleTemplate: draft.title,
    summaryTemplate: draft.summary,
    bodyTemplate: draft.body,
    actionNote: null,
  });
}

function replaceTokens(
  input: string,
  variables: Record<string, string>,
): string {
  return input.replace(TOKEN_REGEX, (full, token: string) => {
    const replacement = variables[token]?.trim();
    return replacement ? replacement : full;
  });
}

export function resolveProposalTemplate(
  template: ProposalTemplate,
  variables: Record<string, string>,
): {
  draft: ProposalMetadataDraft;
  unresolvedTokens: string[];
} {
  const title = replaceTokens(template.titleTemplate, variables);
  const summary = replaceTokens(template.summaryTemplate, variables);
  const baseBody = replaceTokens(template.bodyTemplate, variables);
  const actionNote = template.actionNote
    ? replaceTokens(template.actionNote, variables).trim()
    : "";
  const body = actionNote ? `${baseBody}\n\nAction skeleton:\n${actionNote}` : baseBody;

  const draft: ProposalMetadataDraft = {
    title,
    summary,
    body,
    discussionUrl: template.discussionUrl,
    supersedes: null,
  };

  return {
    draft,
    unresolvedTokens: findUnresolvedTemplateTokens(draft),
  };
}

export function validateProposalTemplateInput(
  input: ProposalTemplateDraftInput,
): string | null {
  if (!input.name.trim()) return "Template name is required.";
  if (!input.titleTemplate.trim()) return "Template title is required.";
  if (!input.summaryTemplate.trim()) return "Template summary is required.";
  if (!input.bodyTemplate.trim()) return "Template body is required.";
  const url = input.discussionUrl?.trim();
  if (url && !isSafeDiscussionUrl(url)) {
    return "Template discussion link must be a valid HTTPS URL.";
  }
  return null;
}

export function readProposalTemplates(scopeId: string): ProposalTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(scopeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProposalTemplate =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as ProposalTemplate).id === "string" &&
        typeof (item as ProposalTemplate).name === "string" &&
        typeof (item as ProposalTemplate).titleTemplate === "string" &&
        typeof (item as ProposalTemplate).summaryTemplate === "string" &&
        typeof (item as ProposalTemplate).bodyTemplate === "string",
    );
  } catch {
    return [];
  }
}

export function writeProposalTemplates(
  scopeId: string,
  templates: ProposalTemplate[],
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(scopeId), JSON.stringify(templates));
}

export function saveProposalTemplate(
  scopeId: string,
  input: ProposalTemplateDraftInput,
): ProposalTemplate {
  const err = validateProposalTemplateInput(input);
  if (err) throw new Error(err);

  const existing = readProposalTemplates(scopeId);
  const created: ProposalTemplate = {
    id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim(),
    cadence: input.cadence.trim() || "Monthly",
    titleTemplate: input.titleTemplate.trim(),
    summaryTemplate: input.summaryTemplate.trim(),
    bodyTemplate: input.bodyTemplate.trim(),
    discussionUrl: input.discussionUrl?.trim() || null,
    actionNote: input.actionNote?.trim() || null,
    createdAt: new Date().toISOString(),
  };
  writeProposalTemplates(scopeId, [...existing, created]);
  return created;
}

export function deleteProposalTemplate(
  scopeId: string,
  templateId: string,
): ProposalTemplate[] {
  const next = readProposalTemplates(scopeId).filter(
    (entry) => entry.id !== templateId,
  );
  writeProposalTemplates(scopeId, next);
  return next;
}
