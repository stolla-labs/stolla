import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  buildGovernanceReminderPayload,
  dispatchTelegramReminder,
  type GovernanceReminderPayload,
  TelegramReminderStore,
} from "./telegram-reminders";

const wallet = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 41));

describe("TelegramReminderStore and delivery", () => {
  it("blocks delivery for unlinked wallets and delivers after one-time code link", async () => {
    const store = new TelegramReminderStore();
    const sent: Array<{ chatId: string; payload: GovernanceReminderPayload }> = [];
    const sendMessage = vi.fn(
      async (chatId: string, payload: GovernanceReminderPayload) => {
        sent.push({ chatId, payload });
      },
    );

    const unlinked = await dispatchTelegramReminder({
      store,
      walletAddress: wallet,
      event: {
        communityId: "comm-1",
        communityName: "Builders Guild",
        proposalId: "prop-42",
        proposalTitle: "Fund testnet QA",
        eventType: "new_proposal",
      },
      sendMessage,
    });

    expect(unlinked).toEqual({ sent: false, reason: "unlinked" });
    expect(sendMessage).not.toHaveBeenCalled();

    const { code } = store.createLinkCode(wallet, 1_000);
    const linked = store.handleTelegramCommand({
      chatId: "998877",
      text: `/start ${code}`,
      nowMs: 2_000,
    });
    expect(linked.ok).toBe(true);
    expect(linked.action).toBe("linked");

    // Reusing the one-time code must fail
    const reused = store.handleTelegramCommand({
      chatId: "112233",
      text: `/start ${code}`,
      nowMs: 3_000,
    });
    expect(reused.ok).toBe(false);

    const delivered = await dispatchTelegramReminder({
      store,
      walletAddress: wallet,
      nowUtcHour: 12,
      event: {
        communityId: "comm-1",
        communityName: "Builders Guild",
        proposalId: "prop-42",
        proposalTitle: "Fund testnet QA",
        eventType: "ending_24h",
        appOrigin: "https://stolla.app",
      },
      sendMessage,
    });

    expect(delivered.sent).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sent[0]?.chatId).toBe("998877");
    expect(sent[0]?.payload.deepLink).toBe(
      "https://stolla.app/community/comm-1/proposals/prop-42",
    );
  });

  it("respects quiet hours and stops all deliveries immediately after /unsubscribe", async () => {
    const store = new TelegramReminderStore();
    const sent: Array<{ chatId: string; payload: GovernanceReminderPayload }> = [];
    const sendMessage = vi.fn(
      async (chatId: string, payload: GovernanceReminderPayload) => {
        sent.push({ chatId, payload });
      },
    );
    const { code } = store.createLinkCode(wallet, 1_000);
    store.handleTelegramCommand({ chatId: "554433", text: `/start ${code}`, nowMs: 2_000 });
    store.updatePreferences(wallet, { quietHoursStartUtc: 22, quietHoursEndUtc: 6 });

    const quiet = await dispatchTelegramReminder({
      store,
      walletAddress: wallet,
      nowUtcHour: 23,
      event: {
        communityId: "comm-1",
        communityName: "Builders Guild",
        proposalId: "prop-9",
        proposalTitle: "Treasury allocation",
        eventType: "ending_1h",
      },
      sendMessage,
    });
    expect(quiet).toEqual({ sent: false, reason: "quiet_hours" });

    const unsub = store.handleTelegramCommand({
      chatId: "554433",
      text: "/unsubscribe",
    });
    expect(unsub.action).toBe("unsubscribed");

    const afterUnsub = await dispatchTelegramReminder({
      store,
      walletAddress: wallet,
      nowUtcHour: 12,
      event: {
        communityId: "comm-1",
        communityName: "Builders Guild",
        proposalId: "prop-9",
        proposalTitle: "Treasury allocation",
        eventType: "ending_1h",
      },
      sendMessage,
    });
    expect(afterUnsub).toEqual({ sent: false, reason: "unlinked" });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("builds deep-linked reminder payloads consistently", () => {
    const payload = buildGovernanceReminderPayload({
      communityId: "comm abc",
      communityName: "Stellar DAO",
      proposalId: "p-1",
      proposalTitle: "Upgrade quorum",
      eventType: "new_proposal",
    });
    expect(payload.deepLink).toBe("/community/comm%20abc/proposals/p-1");
    expect(payload.text).toContain("Upgrade quorum");
  });
});
