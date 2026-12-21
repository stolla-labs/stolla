import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import SecurityPage, { SECURITY_REPORT_URL } from "@/app/(landing)/security/page";
import { Footer } from "@/components/Footer";
import { LandingFooter } from "@/components/landing/LandingFooter";

vi.mock("@/lib/scroll", () => ({ scrollToSection: vi.fn() }));

describe("security disclosure page", () => {
  it("tells reporters not to open public issues and links private reporting", () => {
    render(<SecurityPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /responsible disclosure/i }),
    ).toBeTruthy();
    expect(
      screen.getByText(/do not open a public github issue/i),
    ).toBeTruthy();
    const link = screen.getByRole("link", {
      name: /private vulnerability reporting/i,
    });
    expect(link.getAttribute("href")).toBe(SECURITY_REPORT_URL);
    expect(screen.getByText(/bug bounty program/i)).toBeTruthy();
  });

  it("warns against sending keys and seed phrases and publishes none", () => {
    const { container } = render(<SecurityPage />);
    const text = container.textContent ?? "";

    expect(text).toMatch(/seed phrases/i);
    expect(text).not.toMatch(/\bS[A-Z2-7]{55}\b/);
    expect(text).not.toMatch(/https?:\/\/(?!github\.com)/i);
  });

  it("is linked from both footers", () => {
    const { unmount } = render(<Footer />);
    expect(
      screen.getByRole("link", { name: "Security" }).getAttribute("href"),
    ).toBe("/security");
    unmount();

    render(<LandingFooter />);
    expect(
      screen.getByRole("link", { name: "Security" }).getAttribute("href"),
    ).toBe("/security");
  });

  it("is linked from the README", () => {
    const readme = readFileSync(
      resolve(process.cwd(), "../../README.md"),
      "utf8",
    );
    expect(readme).toContain("(SECURITY.md)");
  });
});
