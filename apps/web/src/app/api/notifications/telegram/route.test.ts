import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "./route";
import { consumeLinkCode } from "@/lib/notifications/telegram";
import { resetTelegramStore } from "@/lib/notifications/telegram-store";

const WALLET = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

beforeEach(() => {
  resetTelegramStore();
});

describe("telegram notification API", () => {
  it("creates a one-time link code for a valid wallet", async () => {
    const response = await POST(
      new Request("http://localhost/api/notifications/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create-link",
          walletAddress: WALLET,
          communityIds: ["C1"],
        }),
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { code: string };
    expect(payload.code).toHaveLength(8);
    consumeLinkCode(payload.code, "99");
    const status = await GET(
      new Request(`http://localhost/api/notifications/telegram?wallet=${WALLET}`),
    );
    const body = (await status.json()) as { linked: boolean };
    expect(body.linked).toBe(true);
  });

  it("rejects an unlinked disable-all request", async () => {
    const response = await POST(
      new Request("http://localhost/api/notifications/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable-all", walletAddress: WALLET }),
      }),
    );
    expect(response.status).toBe(400);
  });
});
