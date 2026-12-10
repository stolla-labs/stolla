import { StrKey } from "@stellar/stellar-sdk";

export type DigestCommunityScope = "watched_only" | "memberships";

export interface DigestSubscription {
  walletAddress: string;
  email: string;
  verified: boolean;
  unsubscribed: boolean;
  scope: DigestCommunityScope;
  optedInCommunityIds: string[];
  verificationToken: string | null;
  unsubscribeToken: string;
  updatedAtMs: number;
}

export interface DigestProposalItem {
  kind: "new_proposal" | "ending_soon";
  communityId: string;
  communityName: string;
  source: "watched" | "membership";
  proposalId: string;
  proposalTitle: string;
  deadlineLabel?: string;
}

export interface DigestMembershipChange {
  kind: "membership_added" | "membership_removed";
  communityId: string;
  communityName: string;
  source: "watched" | "membership";
  summary: string;
}

export interface DigestComposeInput {
  subscription: DigestSubscription;
  proposals: DigestProposalItem[];
  membershipChanges?: DigestMembershipChange[];
  appOrigin: string;
  weekLabel: string;
}

export interface ComposedWeeklyDigest {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: {
    "List-Unsubscribe": string;
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click";
  };
  deepLinks: string[];
  itemCount: number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

export function buildUnsubscribeUrl(appOrigin: string, token: string): string {
  const base = appOrigin.replace(/\/$/, "");
  return `${base}/api/notifications/digest/unsubscribe?token=${encodeURIComponent(token)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function matchesSubscriptionFilter(
  subscription: DigestSubscription,
  communityId: string,
  source: "watched" | "membership",
): boolean {
  if (subscription.scope === "watched_only" && source !== "watched") {
    return false;
  }
  if (subscription.scope === "memberships" && source !== "membership") {
    return false;
  }
  if (subscription.optedInCommunityIds.length > 0) {
    return subscription.optedInCommunityIds.includes(communityId);
  }
  return true;
}

/**
 * Compose one weekly governance email digest limited strictly to verified,
 * opted-in communities with List-Unsubscribe one-click opt-out headers.
 */
export function composeWeeklyGovernanceDigest(
  input: DigestComposeInput,
): ComposedWeeklyDigest | null {
  const { subscription, appOrigin, weekLabel } = input;
  if (!subscription.verified || subscription.unsubscribed) {
    return null;
  }

  const proposals = input.proposals.filter((item) =>
    matchesSubscriptionFilter(subscription, item.communityId, item.source),
  );
  const membershipChanges = (input.membershipChanges ?? []).filter((item) =>
    matchesSubscriptionFilter(subscription, item.communityId, item.source),
  );

  const itemCount = proposals.length + membershipChanges.length;
  if (itemCount === 0) {
    return null;
  }

  const origin = appOrigin.replace(/\/$/, "");
  const unsubscribeUrl = buildUnsubscribeUrl(
    origin,
    subscription.unsubscribeToken,
  );
  const deepLinks: string[] = [];

  const textLines: string[] = [
    `Stolla weekly governance digest (${weekLabel})`,
    "",
  ];
  const htmlItems: string[] = [];

  const newProposals = proposals.filter((p) => p.kind === "new_proposal");
  const endingSoon = proposals.filter((p) => p.kind === "ending_soon");

  const renderProposalGroup = (heading: string, list: DigestProposalItem[]) => {
    if (list.length === 0) return;
    textLines.push(`${heading}:`);
    htmlItems.push(`<h3>${escapeHtml(heading)}</h3><ul>`);
    for (const item of list) {
      const link = `${origin}/community/${encodeURIComponent(item.communityId)}/proposals/${encodeURIComponent(item.proposalId)}`;
      deepLinks.push(link);
      const deadline = item.deadlineLabel ? ` (${item.deadlineLabel})` : "";
      textLines.push(
        `- [${item.communityName}] ${item.proposalTitle}${deadline}: ${link}`,
      );
      htmlItems.push(
        `<li><strong>${escapeHtml(item.communityName)}</strong>: <a href="${escapeHtml(link)}">${escapeHtml(item.proposalTitle)}</a>${escapeHtml(deadline)}</li>`,
      );
    }
    textLines.push("");
    htmlItems.push("</ul>");
  };

  renderProposalGroup("New proposals", newProposals);
  renderProposalGroup("Ending soon", endingSoon);

  if (membershipChanges.length > 0) {
    textLines.push("Membership updates:");
    htmlItems.push("<h3>Membership updates</h3><ul>");
    for (const change of membershipChanges) {
      const link = `${origin}/communities/${encodeURIComponent(change.communityId)}`;
      deepLinks.push(link);
      textLines.push(`- [${change.communityName}] ${change.summary}: ${link}`);
      htmlItems.push(
        `<li><strong>${escapeHtml(change.communityName)}</strong>: <a href="${escapeHtml(link)}">${escapeHtml(change.summary)}</a></li>`,
      );
    }
    textLines.push("");
    htmlItems.push("</ul>");
  }

  textLines.push(`Unsubscribe in one click: ${unsubscribeUrl}`);

  const html = [
    `<div style="font-family:sans-serif;line-height:1.5">`,
    `<h2>Stolla weekly governance digest (${escapeHtml(weekLabel)})</h2>`,
    ...htmlItems,
    `<p style="margin-top:24px;font-size:12px"><a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe from weekly digests</a></p>`,
    `</div>`,
  ].join("");

  return {
    to: subscription.email,
    subject: `Stolla weekly governance digest - ${weekLabel} (${itemCount} updates)`,
    text: textLines.join("\n"),
    html,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    deepLinks,
    itemCount,
  };
}

export class WeeklyDigestStore {
  private readonly byWallet = new Map<string, DigestSubscription>();
  private readonly walletByVerifyToken = new Map<string, string>();
  private readonly walletByUnsubToken = new Map<string, string>();
  private tokenSeq = 0;

  private nextToken(prefix: string): string {
    this.tokenSeq += 1;
    return `${prefix}-${this.tokenSeq.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  getSubscription(walletAddress: string): DigestSubscription | null {
    return this.byWallet.get(walletAddress) ?? null;
  }

  registerEmail(params: {
    walletAddress: string;
    email: string;
    scope?: DigestCommunityScope;
    optedInCommunityIds?: string[];
    nowMs?: number;
  }): { subscription: DigestSubscription; verificationToken: string } {
    const walletAddress = params.walletAddress.trim();
    const email = params.email.trim().toLowerCase();

    if (!StrKey.isValidEd25519PublicKey(walletAddress)) {
      throw new Error("Valid Stellar walletAddress is required.");
    }
    if (!isValidEmailAddress(email)) {
      throw new Error("Please enter a valid email address.");
    }

    const existing = this.byWallet.get(walletAddress);
    if (existing?.verificationToken) {
      this.walletByVerifyToken.delete(existing.verificationToken);
    }

    const verificationToken = this.nextToken("verify");
    const unsubscribeToken =
      existing?.unsubscribeToken ?? this.nextToken("unsub");

    const emailChanged = existing?.email !== email;
    const subscription: DigestSubscription = {
      walletAddress,
      email,
      verified: emailChanged ? false : Boolean(existing?.verified),
      unsubscribed: false,
      scope: params.scope ?? existing?.scope ?? "watched_only",
      optedInCommunityIds:
        params.optedInCommunityIds ?? existing?.optedInCommunityIds ?? [],
      verificationToken: emailChanged
        ? verificationToken
        : (existing?.verificationToken ?? verificationToken),
      unsubscribeToken,
      updatedAtMs: params.nowMs ?? Date.now(),
    };

    if (subscription.verificationToken) {
      this.walletByVerifyToken.set(subscription.verificationToken, walletAddress);
    }
    this.walletByUnsubToken.set(unsubscribeToken, walletAddress);
    this.byWallet.set(walletAddress, subscription);

    return {
      subscription,
      verificationToken: subscription.verificationToken ?? verificationToken,
    };
  }

  verifyEmailToken(token: string, nowMs = Date.now()): DigestSubscription | null {
    const clean = token.trim();
    const wallet = this.walletByVerifyToken.get(clean);
    if (!wallet) return null;

    const current = this.byWallet.get(wallet);
    if (!current) return null;

    this.walletByVerifyToken.delete(clean);
    const updated: DigestSubscription = {
      ...current,
      verified: true,
      verificationToken: null,
      unsubscribed: false,
      updatedAtMs: nowMs,
    };
    this.byWallet.set(wallet, updated);
    return updated;
  }

  updatePreferences(
    walletAddress: string,
    patch: {
      scope?: DigestCommunityScope;
      optedInCommunityIds?: string[];
    },
    nowMs = Date.now(),
  ): DigestSubscription | null {
    const current = this.byWallet.get(walletAddress.trim());
    if (!current) return null;
    const updated: DigestSubscription = {
      ...current,
      scope: patch.scope ?? current.scope,
      optedInCommunityIds:
        patch.optedInCommunityIds ?? current.optedInCommunityIds,
      updatedAtMs: nowMs,
    };
    this.byWallet.set(current.walletAddress, updated);
    return updated;
  }

  unsubscribeByToken(token: string, nowMs = Date.now()): boolean {
    const wallet = this.walletByUnsubToken.get(token.trim());
    if (!wallet) return false;
    const current = this.byWallet.get(wallet);
    if (!current) return false;
    this.byWallet.set(wallet, {
      ...current,
      unsubscribed: true,
      updatedAtMs: nowMs,
    });
    return true;
  }

  async runWeeklyDigestCycle(params: {
    proposals: DigestProposalItem[];
    membershipChanges?: DigestMembershipChange[];
    appOrigin: string;
    weekLabel: string;
    sendEmail: (digest: ComposedWeeklyDigest) => Promise<void>;
  }): Promise<{ sentCount: number; skippedCount: number }> {
    let sentCount = 0;
    let skippedCount = 0;

    for (const subscription of this.byWallet.values()) {
      const digest = composeWeeklyGovernanceDigest({
        subscription,
        proposals: params.proposals,
        membershipChanges: params.membershipChanges,
        appOrigin: params.appOrigin,
        weekLabel: params.weekLabel,
      });
      if (!digest) {
        skippedCount += 1;
        continue;
      }
      await params.sendEmail(digest);
      sentCount += 1;
    }

    return { sentCount, skippedCount };
  }
}

export const defaultWeeklyDigestStore = new WeeklyDigestStore();
