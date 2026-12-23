import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { publishChanges, summarize } from "@/lib/community/changes";
import { SettingsHistory } from "./SettingsHistory";

afterEach(() => vi.unstubAllGlobals());

it("publishes only field summaries and renders them for a viewer without a wallet", async () => {
  const changes = summarize({ name: "Alpha", description: "" },
    { name: "Beta", description: "https://discord.com/api/webhooks/private" });
  const row = { actor: "owner", at: 1000, changes };
  const request = vi.fn().mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: true, json: async () => [row] });
  vi.stubGlobal("fetch", request);
  await publishChanges("atlas", row, async () => ({ signedMessage: "test" }));
  expect(request.mock.calls[0][1].body).not.toContain("private");
  render(<SettingsHistory id="atlas" />);
  expect(await screen.findByText("name changed · 5 → 4 characters")).toBeVisible();
  expect(screen.getByText(/owner/)).toBeVisible();
});

it("renders an empty history and skips unchanged saves", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
  vi.stubGlobal("fetch", request);
  await publishChanges("a", { actor: "owner", at: 1, changes: [] }, vi.fn());
  expect(request).not.toHaveBeenCalled();
  render(<SettingsHistory id="a" />);
  expect(await screen.findByText("No recorded changes.")).toBeVisible();
});
