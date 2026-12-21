import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dispatchGovernanceReminder,
  listReminderChannels,
  registerReminderChannel,
  resetReminderChannels,
} from "./dispatcher";
import { ensureDefaultReminderChannels, resetDefaultReminderChannelsFlag } from "./channels";
import { isInQuietHours } from "./quiet-hours";
import {
  consumeLinkCode,
  createLinkCode,
  deliverTelegramReminder,
  deliverTelegramReminderToWallet,
  disableAllReminders,
  handleTelegramUpdate,
  savePreferences,
  unsubscribeChat,
} from "./telegram";
import { resetTelegramStore } from "./telegram-store";
import type { GovernanceReminder } from "./types";

const WALLET = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const COMMUNITY = "CC67AYTYD52YNMSFXUMGGINQPFIZG5M5YELUA36UOKZK5YMOLNE7Y3EH";
const OTHER_COMMUNITY = "CBNLN62LU545PM2ECR66E7SSUE6G3LOC5NSWH3SVYPS6J225NS72D2JB";

const reminder: GovernanceReminder = {
  kind: "new_proposal",
  communityId: COMMUNITY,
  communityName: "Aqua DAO",
  proposalId: "abc123",
  proposalTitle: "Fund the audit",
  origin: "https://stolla.example",
};

function linkWallet(wallet = WALLET, chatId = "1001", communityIds = [COMMUNITY]) {
  const created = createLinkCode(wallet, communityIds, new Date("2026-12-21T12:00:00.000Z"));
  return consumeLinkCode(created.code, chatId, new Date("2026-12-21T12:01:00.000Z"));
}

beforeEach(() => {
  resetTelegramStore();
  resetReminderChannels();
  resetDefaultReminderChannelsFlag();
});

describe("Telegram link flow", () => {
  it("links a wallet after the bot consumes a one-time code", () => {
    const created = createLinkCode(WALLET, [COMMUNITY], new Date("2026-12-21T12:00:00.000Z"));
    expect(created.code).toHaveLength(8);
    const link = consumeLinkCode(created.code, "555", new Date("2026-12-21T12:01:00.000Z"));
    expect(link.walletAddress).toBe(WALLET);
    expect(link.chatId).toBe("555");
    expect(link.communityIds).toEqual([COMMUNITY]);
  });

  it("rejects a reused or unknown code", () => {
    const created = createLinkCode(WALLET, [COMMUNITY], new Date("2026-12-21T12:00:00.000Z"));
    consumeLinkCode(created.code, "555", new Date("2026-12-21T12:01:00.000Z"));
    expect(() => consumeLinkCode(created.code, "556")).toThrow(/unknown or already used/i);
  });

  it("rejects an expired code", () => {
    const created = createLinkCode(WALLET, [COMMUNITY], new Date("2026-12-21T12:00:00.000Z"));
    expect(() =>
      consumeLinkCode(created.code, "555", new Date("2026-12-21T12:16:00.000Z")),
    ).toThrow(/expired/i);
  });
});

describe("Telegram delivery", () => {
  it("does not message an unlinked wallet", async () => {
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    expect(result).toEqual({ sent: false, reason: "unlinked" });
    expect(sender).not.toHaveBeenCalled();
  });

  it("sends a reminder with a proposal detail deep link", async () => {
    linkWallet();
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    expect(result.sent).toBe(true);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender.mock.calls[0][0]).toBe("1001");
    expect(sender.mock.calls[0][1]).toContain(
      "https://stolla.example/communities/CC67AYTYD52YNMSFXUMGGINQPFIZG5M5YELUA36UOKZK5YMOLNE7Y3EH/proposals/abc123",
    );
  });

  it("skips communities the wallet does not follow", async () => {
    linkWallet(WALLET, "1001", [COMMUNITY]);
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(
      WALLET,
      { ...reminder, communityId: OTHER_COMMUNITY },
      { sender },
    );
    expect(result).toEqual({ sent: false, reason: "community_not_followed" });
    expect(sender).not.toHaveBeenCalled();
  });

  it("holds delivery during quiet hours", async () => {
    linkWallet();
    savePreferences(WALLET, {
      quietHours: { enabled: true, startHour: 22, endHour: 7 },
    });
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, {
      sender,
      now: new Date("2026-12-21T23:15:00.000Z"),
    });
    expect(result.reason).toBe("quiet_hours");
    expect(sender).not.toHaveBeenCalled();
  });

  it("disables every reminder in one action", async () => {
    linkWallet();
    disableAllReminders(WALLET);
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    expect(result.reason).toBe("disabled");
    expect(sender).not.toHaveBeenCalled();
  });

  it("does not send the same threshold twice", async () => {
    linkWallet();
    const sender = vi.fn();
    await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    const second = await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    expect(second.reason).toBe("already_delivered");
    expect(sender).toHaveBeenCalledTimes(1);
  });
});

describe("Telegram unsubscribe", () => {
  it("stops delivery after /unsubscribe", async () => {
    linkWallet(WALLET, "1001");
    const sender = vi.fn();
    const handled = await handleTelegramUpdate(
      { message: { chat: { id: 1001 }, text: "/unsubscribe" } },
      { sender },
    );
    expect(handled.handled).toBe(true);
    expect(unsubscribeChat("1001")).toBeUndefined();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, { sender });
    expect(result.reason).toBe("unlinked");
    expect(sender.mock.calls.some((call) => String(call[1]).includes("Fund the audit"))).toBe(
      false,
    );
  });

  it("links through the webhook /start CODE command", async () => {
    const created = createLinkCode(WALLET, [COMMUNITY]);
    const sender = vi.fn();
    await handleTelegramUpdate(
      { message: { chat: { id: 42 }, text: `/start ${created.code}` } },
      { sender },
    );
    const delivery = vi.fn();
    const result = await deliverTelegramReminderToWallet(WALLET, reminder, { sender: delivery });
    expect(result.sent).toBe(true);
    expect(delivery).toHaveBeenCalledTimes(1);
  });
});

describe("shared dispatcher", () => {
  it("delivers through the registered Telegram channel", async () => {
    linkWallet();
    const sender = vi.fn();
    resetReminderChannels();
    resetDefaultReminderChannelsFlag();
    registerReminderChannel({
      id: "telegram",
      deliver: (event) => deliverTelegramReminder(event, { sender }),
    });
    const deliveries = await dispatchGovernanceReminder(reminder);
    expect(deliveries[0]?.sent).toBe(1);
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it("does not register a Discord channel in this change", () => {
    ensureDefaultReminderChannels();
    expect(listReminderChannels()).toEqual(["telegram"]);
  });
});

describe("quiet hours helper", () => {
  it("treats an overnight window as quiet", () => {
    expect(
      isInQuietHours(new Date("2026-12-21T23:00:00.000Z"), {
        enabled: true,
        startHour: 22,
        endHour: 7,
      }),
    ).toBe(true);
    expect(
      isInQuietHours(new Date("2026-12-21T12:00:00.000Z"), {
        enabled: true,
        startHour: 22,
        endHour: 7,
      }),
    ).toBe(false);
  });
});

describe("unrelated wallet isolation", () => {
  it("does not deliver another wallet's reminder to this chat", async () => {
    linkWallet(WALLET, "1001");
    const sender = vi.fn();
    const result = await deliverTelegramReminderToWallet(OTHER, reminder, { sender });
    expect(result.reason).toBe("unlinked");
    expect(sender).not.toHaveBeenCalled();
  });
});
