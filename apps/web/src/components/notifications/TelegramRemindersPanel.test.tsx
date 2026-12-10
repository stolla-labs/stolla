import { StrKey } from "@stellar/stellar-sdk";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TELEGRAM_PRIVACY_NOTE } from "@/lib/notifications/telegram-reminders";
import { TelegramRemindersPanel } from "./TelegramRemindersPanel";

const wallet = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 42));

describe("TelegramRemindersPanel", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("displays privacy note, generates one-time code, and supports disable-all", async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
      if (body.action === "create_link") {
        return new Response(
          JSON.stringify({
            ok: true,
            code: "STOLLA-TEST99",
            botUrl: "https://t.me/StollaVoteBot?start=STOLLA-TEST99",
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TelegramRemindersPanel walletAddress={wallet} />);

    expect(screen.getByText(TELEGRAM_PRIVACY_NOTE)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Generate Telegram link code" }),
    );
    await waitFor(() => {
      expect(screen.getByText("STOLLA-TEST99")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Disable all reminders" }),
    );
    await waitFor(() => {
      expect(screen.getByText("All Telegram reminders disabled.")).toBeInTheDocument();
    });
  });
});
