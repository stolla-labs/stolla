import { beforeEach, describe, expect, it } from "vitest";
import {
  BUILTIN_PROPOSAL_TEMPLATES,
  deleteProposalTemplate,
  extractTemplateTokens,
  findUnresolvedTemplateTokens,
  readProposalTemplates,
  resolveProposalTemplate,
  saveProposalTemplate,
  validateProposalTemplateInput,
} from "./proposal-templates";

describe("proposal-templates (#505)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("extracts tokens and resolves {{month}} / {{amount}} placeholders while flagging unresolved ones", () => {
    const monthly = BUILTIN_PROPOSAL_TEMPLATES[0];
    expect(extractTemplateTokens(monthly)).toEqual(["month", "amount"]);

    const partial = resolveProposalTemplate(monthly, { month: "January 2027" });
    expect(partial.draft.title).toBe("Ops & Contributor Stipends - January 2027");
    expect(partial.draft.body).toContain("{{amount}} USDC");
    expect(partial.unresolvedTokens).toEqual(["amount"]);

    const full = resolveProposalTemplate(monthly, {
      month: "January 2027",
      amount: "2500",
    });
    expect(full.unresolvedTokens).toEqual([]);
    expect(findUnresolvedTemplateTokens(full.draft)).toEqual([]);
    expect(full.draft.body).toContain("2500 USDC for January 2027 operations");
  });

  it("supports saving, reading per-community, and deleting templates", () => {
    const created = saveProposalTemplate("comm-alpha", {
      name: "Moderator Stipend",
      cadence: "Monthly",
      titleTemplate: "Mod Stipend {{month}}",
      summaryTemplate: "Pay mod team for {{month}}",
      bodyTemplate: "Details for {{month}}.",
      actionNote: "Send {{amount}} USDC",
    });

    expect(readProposalTemplates("comm-alpha")).toHaveLength(1);
    expect(readProposalTemplates("comm-beta")).toHaveLength(0);

    deleteProposalTemplate("comm-alpha", created.id);
    expect(readProposalTemplates("comm-alpha")).toHaveLength(0);
  });

  it("validates required fields and https discussion URL", () => {
    expect(
      validateProposalTemplateInput({
        name: "",
        cadence: "Monthly",
        titleTemplate: "T",
        summaryTemplate: "S",
        bodyTemplate: "B",
      }),
    ).toMatch(/name is required/i);

    expect(
      validateProposalTemplateInput({
        name: "Ops",
        cadence: "Monthly",
        titleTemplate: "T",
        summaryTemplate: "S",
        bodyTemplate: "B",
        discussionUrl: "http://insecure.example.com",
      }),
    ).toMatch(/HTTPS/i);
  });
});
