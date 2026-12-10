import { beforeEach, describe, expect, it } from "vitest";
import {
  addCommunityFaqItem,
  deleteCommunityFaqItem,
  parseFaqAnswerSegments,
  readCommunityFaq,
  sanitizeFaqText,
  updateCommunityFaqItem,
} from "./faq";

describe("community FAQ helper (#526)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("strips unsafe HTML tags, scripts, and javascript URIs", () => {
    const dirty =
      '<script>alert(1)</script><img src=x onerror=alert(2)>Visit <a href="javascript:alert(3)">here</a> or [docs](https://docs.example.org).';
    const clean = sanitizeFaqText(dirty);
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("<img");
    expect(clean).not.toContain("<a");
    expect(clean).not.toContain("javascript:");

    const segments = parseFaqAnswerSegments(clean);
    expect(segments.some((s) => s.type === "link" && s.href === "https://docs.example.org")).toBe(true);
  });

  it("parses restricted inline markdown (**bold**, `code`, https links) safely", () => {
    const segments = parseFaqAnswerSegments(
      "Use **Self-delegate** with `get_votes` or check [Guide](https://stolla.xyz/guide).",
    );
    expect(segments).toEqual([
      { type: "text", value: "Use " },
      { type: "bold", value: "Self-delegate" },
      { type: "text", value: " with " },
      { type: "code", value: "get_votes" },
      { type: "text", value: " or check " },
      { type: "link", label: "Guide", href: "https://stolla.xyz/guide" },
      { type: "text", value: "." },
    ]);
  });

  it("supports add, update, read, and delete scoped per community", () => {
    const added = addCommunityFaqItem(
      "comm-1",
      "<b>Who can vote?</b>",
      "Any holder with delegated voting power.",
    );
    expect(added).toHaveLength(1);
    expect(added[0].question).toBe("Who can vote?");
    expect(readCommunityFaq("comm-2")).toHaveLength(0);

    const updated = updateCommunityFaqItem(
      "comm-1",
      added[0].id,
      "Who can propose?",
      "Holders meeting threshold.",
    );
    expect(updated[0].question).toBe("Who can propose?");

    const remaining = deleteCommunityFaqItem("comm-1", added[0].id);
    expect(remaining).toHaveLength(0);
  });
});
