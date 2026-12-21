import { DISCORD_EMBED_COLOR, type DiscordAlertEvent, type DiscordWebhookPayload } from "./types";

export function proposalDeepLink(
  appBaseUrl: string,
  communityId: string,
  proposalId: string,
): string {
  const base = appBaseUrl.replace(/\/$/, "");
  return `${base}/communities/${encodeURIComponent(communityId)}/proposals/${encodeURIComponent(proposalId)}`;
}

export function communitySettingsLink(appBaseUrl: string, communityId: string): string {
  const base = appBaseUrl.replace(/\/$/, "");
  return `${base}/communities/${encodeURIComponent(communityId)}/settings`;
}

function proposalLabel(title: string | undefined, proposalId: string): string {
  const trimmed = title?.trim();
  if (trimmed) return trimmed;
  return `Proposal ${proposalId.slice(0, 8)}`;
}

export function buildTestPingPayload(
  appBaseUrl: string,
  communityId: string,
  communityName: string | null,
): DiscordWebhookPayload {
  const name = communityName?.trim() || "this community";
  return {
    embeds: [
      {
        title: "Stolla webhook test",
        description: `Discord alerts are connected for ${name}.`,
        url: communitySettingsLink(appBaseUrl, communityId),
        color: DISCORD_EMBED_COLOR,
      },
    ],
  };
}

export function buildAlertPayload(input: {
  event: DiscordAlertEvent;
  title?: string;
  proposalId: string;
  communityId: string;
  communityName: string | null;
  appBaseUrl: string;
}): DiscordWebhookPayload {
  const link = proposalDeepLink(input.appBaseUrl, input.communityId, input.proposalId);
  const label = proposalLabel(input.title, input.proposalId);
  const community = input.communityName?.trim() || "Community";

  const copy: Record<DiscordAlertEvent, { title: string; description: string }> = {
    proposalCreated: {
      title: `New proposal: ${label}`,
      description: `${community} opened a proposal. Open it to review and vote.`,
    },
    voteEnding24h: {
      title: `Voting ends in 24 hours: ${label}`,
      description: `${community} voting closes in about 24 hours.`,
    },
    voteEnding1h: {
      title: `Voting ends in 1 hour: ${label}`,
      description: `${community} voting closes in about 1 hour.`,
    },
    proposalQueued: {
      title: `Proposal queued: ${label}`,
      description: `${community} queued a proposal for execution.`,
    },
    proposalExecuted: {
      title: `Proposal executed: ${label}`,
      description: `${community} executed a proposal.`,
    },
    proposalCancelled: {
      title: `Proposal cancelled: ${label}`,
      description: `${community} cancelled a proposal.`,
    },
  };

  return {
    embeds: [
      {
        title: copy[input.event].title,
        description: `${copy[input.event].description}\n${link}`,
        url: link,
        color: DISCORD_EMBED_COLOR,
      },
    ],
  };
}
