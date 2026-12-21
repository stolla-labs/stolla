// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { encryptWebhookUrl, parseEncryptionKey } from "./crypto";
import { dispatchProposalAlerts } from "./dispatch";
import { buildAlertPayload, proposalDeepLink } from "./payload";
import { containsDiscordWebhookSecret, redactSecrets } from "./redact";
import { DiscordWebhookStore, emptyWebhookStore } from "./store";
import { isDiscordWebhookUrl } from "./webhook-url";
import type { ProposalIndexSnapshot } from "@/lib/proposal-index/types";

const KEY = parseEncryptionKey("11".repeat(32))!;
const WEBHOOK = "https://discord.com/api/webhooks/123456789012345678/abcDEF-token_1";
const COMMUNITY_ID = "ab".repeat(32);
const GOVERNOR = "CBCGFEJRIVHLPFXPUNQJ2LSL4YDBNSZVEHIDVYPIQZR2CRDS5EK64QWL";
const PROPOSAL_ID = "cd".repeat(32);
const APP = "https://stolla.example";

function snapshot(overrides: Partial<ProposalIndexSnapshot> = {}): ProposalIndexSnapshot {
  return {
    version: 1,
    configuredStartLedger: 1,
    indexedFromLedger: 1,
    indexedThroughLedger: 20_000,
    historyGap: false,
    gapNote: null,
    records: [
      {
        governorContractId: GOVERNOR,
        proposalId: PROPOSAL_ID,
        events: [
          {
            name: "ProposalCreated",
            ledger: 19_000,
            txHash: "aa",
            description: "Fund the launch workshop",
            voteEnd: 20_000 + 720, // 1 hour at 5s/ledger
          },
        ],
      },
    ],
    ...overrides,
  };
}

function storeWithWebhook(alertFromLedger = 0) {
  const encrypted = encryptWebhookUrl(WEBHOOK, KEY);
  return DiscordWebhookStore.fromSnapshot({
    ...emptyWebhookStore(),
    communities: {
      [COMMUNITY_ID]: {
        ...encrypted,
        events: {
          proposalCreated: true,
          voteEnding24h: true,
          voteEnding1h: true,
          proposalQueued: true,
          proposalExecuted: true,
          proposalCancelled: true,
        },
        alertFromLedger,
        updatedAt: "2026-12-21T00:00:00.000Z",
      },
    },
  });
}

describe("Discord webhook URL validation", () => {
  it("accepts Discord incoming webhook URLs and rejects other hosts", () => {
    expect(isDiscordWebhookUrl(WEBHOOK)).toBe(true);
    expect(isDiscordWebhookUrl("https://evil.example/api/webhooks/1/token")).toBe(false);
    expect(isDiscordWebhookUrl("http://discord.com/api/webhooks/1/token")).toBe(false);
  });
});

describe("secret redaction", () => {
  it("strips webhook URLs from logs and serialized payloads", () => {
    const leaked = `failed POST ${WEBHOOK}`;
    expect(redactSecrets(leaked)).not.toContain("abcDEF-token_1");
    expect(containsDiscordWebhookSecret({ url: WEBHOOK })).toBe(true);
    expect(containsDiscordWebhookSecret({ configured: true })).toBe(false);
  });
});

describe("alert payload", () => {
  it("includes the proposal title and a community deep link", () => {
    const payload = buildAlertPayload({
      event: "proposalCreated",
      title: "Fund the launch workshop",
      proposalId: PROPOSAL_ID,
      communityId: COMMUNITY_ID,
      communityName: "Alpha",
      appBaseUrl: APP,
    });
    expect(payload.embeds[0]?.title).toContain("Fund the launch workshop");
    expect(payload.embeds[0]?.url).toBe(proposalDeepLink(APP, COMMUNITY_ID, PROPOSAL_ID));
    expect(payload.embeds[0]?.description).toContain(
      `/communities/${COMMUNITY_ID}/proposals/${PROPOSAL_ID}`,
    );
  });
});

describe("dispatchProposalAlerts", () => {
  it("posts a new-proposal embed and suppresses duplicate reminders", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(null, { status: 204 });
    });
    const store = storeWithWebhook(0);
    const communities = [
      {
        id: COMMUNITY_ID,
        owner: "GOWNER",
        governorContract: GOVERNOR,
        name: "Alpha",
      },
    ];

    const first = await dispatchProposalAlerts({
      store,
      snapshot: snapshot(),
      communities,
      encryptionKey: KEY,
      appBaseUrl: APP,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(first.delivered).toBeGreaterThanOrEqual(2);
    const bodies = fetchImpl.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
    expect(bodies.some((body) => body.embeds[0].title.includes("Fund the launch workshop"))).toBe(
      true,
    );
    expect(bodies.some((body) => body.embeds[0].title.includes("1 hour"))).toBe(true);
    expect(JSON.stringify(bodies)).not.toContain(WEBHOOK);

    const second = await dispatchProposalAlerts({
      store,
      snapshot: snapshot(),
      communities,
      encryptionKey: KEY,
      appBaseUrl: APP,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(second.delivered).toBe(0);
    expect(second.skipped).toBeGreaterThan(0);
  });

  it("does not replay proposals created before the webhook was saved", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      return new Response(null, { status: 204 });
    });
    const store = storeWithWebhook(19_500);
    const result = await dispatchProposalAlerts({
      store,
      snapshot: snapshot({
        indexedThroughLedger: 19_600,
        records: [
          {
            governorContractId: GOVERNOR,
            proposalId: PROPOSAL_ID,
            events: [
              {
                name: "ProposalCreated",
                ledger: 19_000,
                txHash: "aa",
                description: "Old proposal",
                voteEnd: 40_000,
              },
            ],
          },
        ],
      }),
      communities: [
        {
          id: COMMUNITY_ID,
          owner: "GOWNER",
          governorContract: GOVERNOR,
          name: "Alpha",
        },
      ],
      encryptionKey: KEY,
      appBaseUrl: APP,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.delivered).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
