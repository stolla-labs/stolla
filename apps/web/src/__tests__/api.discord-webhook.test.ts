// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DELETE,
  GET,
  POST,
  PUT,
} from "@/app/api/communities/[id]/discord-webhook/route";
import {
  resetDiscordCommunityAccessForTests,
  setDiscordCommunityAccessForTests,
} from "@/lib/discord-alerts/community-access";
import {
  discordPostRateLimiter,
  settingsRateLimiter,
  testPingRateLimiter,
} from "@/lib/discord-alerts/rate-limit";
import { containsDiscordWebhookSecret } from "@/lib/discord-alerts/redact";
import { setWebhookStoreForTests } from "@/lib/discord-alerts/runtime";
import { DiscordWebhookStore } from "@/lib/discord-alerts/store";

const COMMUNITY_ID = "ab".repeat(32);
const OWNER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const WEBHOOK = "https://discord.com/api/webhooks/123456789012345678/abcDEF-token_1";
const KEY = "11".repeat(32);
const originalEnv = { ...process.env };
const params = { params: Promise.resolve({ id: COMMUNITY_ID }) };

function ownerHeaders(address = OWNER) {
  return {
    "Content-Type": "application/json",
    "X-Stolla-Owner-Address": address,
  };
}

describe("/api/communities/[id]/discord-webhook", () => {
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      DISCORD_WEBHOOK_ENCRYPTION_KEY: KEY,
      DISCORD_APP_BASE_URL: "https://stolla.example",
    };
    settingsRateLimiter.reset();
    testPingRateLimiter.reset();
    discordPostRateLimiter.reset();
    setWebhookStoreForTests(new DiscordWebhookStore());
    setDiscordCommunityAccessForTests({
      lookup: async (id) =>
        id === COMMUNITY_ID
          ? {
              id: COMMUNITY_ID,
              owner: OWNER,
              governorContract: "CBCGFEJRIVHLPFXPUNQJ2LSL4YDBNSZVEHIDVYPIQZR2CRDS5EK64QWL",
              name: "Alpha",
            }
          : null,
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    setWebhookStoreForTests(null);
    resetDiscordCommunityAccessForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("rejects non-owners and never echoes a webhook URL", async () => {
    const response = await PUT(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        method: "PUT",
        headers: ownerHeaders(OTHER),
        body: JSON.stringify({ webhookUrl: WEBHOOK }),
      }),
      params,
    );
    const body = await response.json();
    expect(response.status).toBe(403);
    expect(containsDiscordWebhookSecret(body)).toBe(false);
    expect(JSON.stringify(body)).not.toContain(WEBHOOK);
  });

  it("saves, reports configured status, and sends a mocked test ping", async () => {
    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const put = await PUT(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        method: "PUT",
        headers: ownerHeaders(),
        body: JSON.stringify({ webhookUrl: WEBHOOK }),
      }),
      params,
    );
    const saved = await put.json();
    expect(put.status).toBe(200);
    expect(saved.configured).toBe(true);
    expect(saved.webhookUrl).toBeUndefined();
    expect(containsDiscordWebhookSecret(saved)).toBe(false);

    const get = await GET(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        headers: ownerHeaders(),
      }),
      params,
    );
    const status = await get.json();
    expect(status).toEqual(expect.objectContaining({ configured: true }));
    expect(JSON.stringify(status)).not.toContain("discord.com/api/webhooks");

    const ping = await POST(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        method: "POST",
        headers: ownerHeaders(),
      }),
      params,
    );
    const pingBody = await ping.json();
    expect(ping.status).toBe(200);
    expect(pingBody.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalled();
    const postedUrl = String(fetchSpy.mock.calls[0]?.[0]);
    expect(postedUrl).toBe(WEBHOOK);
    const payload = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(payload.embeds[0].title).toMatch(/webhook test/i);
    expect(JSON.stringify(pingBody)).not.toContain(WEBHOOK);
  });

  it("removes a stored webhook", async () => {
    await PUT(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        method: "PUT",
        headers: ownerHeaders(),
        body: JSON.stringify({ webhookUrl: WEBHOOK }),
      }),
      params,
    );
    const removed = await DELETE(
      new Request(`http://localhost/api/communities/${COMMUNITY_ID}/discord-webhook`, {
        method: "DELETE",
        headers: ownerHeaders(),
      }),
      params,
    );
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual(expect.objectContaining({ configured: false }));
  });
});
