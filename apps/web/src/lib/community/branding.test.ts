import { beforeEach, describe, expect, it } from "vitest";
import {
  contrastRatio,
  pickReadableTextColor,
  readCommunityBranding,
  resolveContrastSafeAccent,
  saveCommunityBranding,
} from "./branding";

describe("community branding & contrast guard (#509)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("computes WCAG contrast ratios and auto-adjusts low-contrast dark accents", () => {
    expect(contrastRatio("#ffffff", "#0b0f19")).toBeGreaterThan(15);

    const tooDark = resolveContrastSafeAccent("#111827");
    expect(tooDark.ok).toBe(true);
    if (!tooDark.ok) return;
    expect(tooDark.adjusted).toBe(true);
    expect(tooDark.notice).toMatch(/Adjusted low-contrast accent/i);
    expect(contrastRatio(tooDark.accentColor, "#0b0f19")).toBeGreaterThanOrEqual(4.5);

    expect(resolveContrastSafeAccent("not-a-hex")).toMatchObject({ ok: false });
  });

  it("chooses readable button foreground text and persists cover URI cleanly", () => {
    expect(pickReadableTextColor("#fde047")).toBe("#0b0f19");
    expect(pickReadableTextColor("#4f46e5")).toBe("#ffffff");

    const saved = saveCommunityBranding("comm-1", {
      coverImageUri: "ipfs://bafybeicover123",
      accentColor: "#38bdf8",
    });
    expect(saved.coverImageUrl).toContain("bafybeicover123");
    expect(readCommunityBranding("comm-1")?.accentColor).toBe("#38bdf8");

    expect(() =>
      saveCommunityBranding("comm-1", { coverImageUri: "javascript:alert(1)" }),
    ).toThrow(/not a supported public URI/i);
  });
});
