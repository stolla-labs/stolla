import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import {
  composeWeeklyGovernanceDigest,
  type ComposedWeeklyDigest,
  WeeklyDigestStore,
} from "./weekly-digest";

const wallet = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 51));

const sampleProposals = [
  {
    kind: "new_proposal" as const,
    communityId: "comm-watched",
    communityName: "Watched Builders",
    source: "watched" as const,
    proposalId: "p-1",
    proposalTitle: "Sponsor newcomer votes",
  },
  {
    kind: "ending_soon" as const,
    communityId: "comm-member",
    communityName: "Core Guild",
    source: "membership" as const,
    proposalId: "p-2",
    proposalTitle: "Q4 budget ratification",
    deadlineLabel: "ends in 18h",
  },
];

describe("WeeklyDigestStore and composer", () => {
  it("never sends digests to unverified email addresses", async () => {
    const store = new WeeklyDigestStore();
    store.registerEmail({
      walletAddress: wallet,
      email: "voter@example.com",
      scope: "watched_only",
    });

    const sent: ComposedWeeklyDigest[] = [];
    const cycle = await store.runWeeklyDigestCycle({
      proposals: sampleProposals,
      appOrigin: "https://stolla.app",
      weekLabel: "2026-W50",
      sendEmail: async (digest) => {
        sent.push(digest);
      },
    });

    expect(cycle).toEqual({ sentCount: 0, skippedCount: 1 });
    expect(sent).toHaveLength(0);
  });

  it("composes digest strictly for opted-in scope with deep links and List-Unsubscribe header, then suppresses after unsubscribe", async () => {
    const store = new WeeklyDigestStore();
    const { verificationToken, subscription } = store.registerEmail({
      walletAddress: wallet,
      email: "voter@example.com",
      scope: "watched_only",
      optedInCommunityIds: ["comm-watched"],
    });
    store.verifyEmailToken(verificationToken);

    const verifiedSub = store.getSubscription(wallet)!;
    const digest = composeWeeklyGovernanceDigest({
      subscription: verifiedSub,
      proposals: sampleProposals,
      membershipChanges: [
        {
          kind: "membership_added",
          communityId: "comm-watched",
          communityName: "Watched Builders",
          source: "watched",
          summary: "Badge #12 minted",
        },
      ],
      appOrigin: "https://stolla.app",
      weekLabel: "2026-W50",
    });

    expect(digest).not.toBeNull();
    expect(digest!.to).toBe("voter@example.com");
    expect(digest!.itemCount).toBe(2);
    expect(digest!.text).toContain("Sponsor newcomer votes");
    expect(digest!.text).not.toContain("Q4 budget ratification");
    expect(digest!.deepLinks).toEqual([
      "https://stolla.app/community/comm-watched/proposals/p-1",
      "https://stolla.app/communities/comm-watched",
    ]);
    expect(digest!.headers["List-Unsubscribe"]).toContain(
      subscription.unsubscribeToken,
    );
    expect(digest!.headers["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );

    const unsubscribed = store.unsubscribeByToken(subscription.unsubscribeToken);
    expect(unsubscribed).toBe(true);

    const sendEmail = vi.fn(async () => {});
    const afterCycle = await store.runWeeklyDigestCycle({
      proposals: sampleProposals,
      appOrigin: "https://stolla.app",
      weekLabel: "2026-W50",
      sendEmail,
    });
    expect(afterCycle).toEqual({ sentCount: 0, skippedCount: 1 });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
