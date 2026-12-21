import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TelegramRemindersPanel } from "./TelegramRemindersPanel";
import { useWallet } from "@/context/WalletProvider";

vi.mock("@/context/WalletProvider", () => ({ useWallet: vi.fn() }));

const mockedWallet = vi.mocked(useWallet);
const WALLET = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

function walletState(address: string | null) {
  return {
    address,
    connect: vi.fn(),
    disconnect: vi.fn(),
    signTransaction: vi.fn(),
    isConnecting: false,
    connectionError: null,
  } as ReturnType<typeof useWallet>;
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockedWallet.mockReturnValue(walletState(WALLET));
  localStorage.clear();
});

describe("TelegramRemindersPanel", () => {
  it("explains the wallet to chat id mapping", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          linked: false,
          enabled: false,
          events: { newProposal: true, ending24h: true, ending1h: true },
          quietHours: { enabled: false, startHour: 22, endHour: 7 },
          communityIds: [],
          botUsername: "StollaBot",
        }),
      }),
    );

    render(<TelegramRemindersPanel />);
    expect(
      await screen.findByText(/mapping between this wallet address and your Telegram chat id/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /generate telegram link code/i })).toBeInTheDocument();
  });

  it("disables every reminder in one action after linking", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/notifications/telegram?")) {
        return {
          ok: true,
          json: async () => ({
            linked: true,
            enabled: true,
            events: { newProposal: true, ending24h: true, ending1h: true },
            quietHours: { enabled: false, startHour: 22, endHour: 7 },
            communityIds: [],
            botUsername: "StollaBot",
          }),
        };
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
      if (body.action === "disable-all") {
        return {
          ok: true,
          json: async () => ({
            linked: true,
            enabled: false,
            events: { newProposal: false, ending24h: false, ending1h: false },
            quietHours: { enabled: false, startHour: 22, endHour: 7 },
            communityIds: [],
            botUsername: "StollaBot",
          }),
        };
      }
      return { ok: false, json: async () => ({ error: "unexpected" }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TelegramRemindersPanel />);
    const disable = await screen.findByRole("button", { name: /disable all reminders/i });
    await userEvent.click(disable);
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/all reminders disabled/i);
    });
    expect(screen.getByText(/status:/i)).toHaveTextContent(/all reminders disabled/i);
  });
});
