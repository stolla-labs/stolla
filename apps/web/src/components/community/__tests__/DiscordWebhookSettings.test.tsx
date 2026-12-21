import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DiscordWebhookSettings } from "../DiscordWebhookSettings";

const COMMUNITY_ID = "ab".repeat(32);
const OWNER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DiscordWebhookSettings", () => {
  it("saves a webhook without rendering the stored URL", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/discord-webhook") && (!init || init.method === undefined || init.method === "GET")) {
        return new Response(JSON.stringify({ configured: false, events: {} }), { status: 200 });
      }
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        expect(body.webhookUrl).toContain("discord.com/api/webhooks");
        return new Response(
          JSON.stringify({
            configured: true,
            events: {
              proposalCreated: true,
              voteEnding24h: true,
              voteEnding1h: true,
              proposalQueued: true,
              proposalExecuted: true,
              proposalCancelled: true,
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DiscordWebhookSettings communityId={COMMUNITY_ID} ownerAddress={OWNER} />);
    expect(await screen.findByText(/no webhook configured/i)).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText("Discord webhook URL"),
      "https://discord.com/api/webhooks/123456789012345678/abcDEF-token_1",
    );
    await userEvent.click(screen.getByRole("button", { name: /save webhook/i }));

    await waitFor(() => {
      expect(screen.getByText(/webhook configured/i)).toBeInTheDocument();
    });
    expect(screen.queryByDisplayValue(/abcDEF-token_1/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Discord webhook URL")).toHaveAttribute("type", "password");
  });
});
