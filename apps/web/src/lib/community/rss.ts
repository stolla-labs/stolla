import { parseProposalDescription } from "@/lib/proposal-metadata";

export const RSS_MAX_ITEMS = 50;

export type RssProposalItem = {
  id: string;
  description: string;
  stateLabel?: string;
  pubDate?: string | null;
};

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function summarizeProposalForRss(item: RssProposalItem): {
  title: string;
  summary: string;
} {
  const parsed = parseProposalDescription(item.description);
  const stateSuffix = item.stateLabel ? ` [${item.stateLabel}]` : "";
  if (parsed.kind === "versioned") {
    return {
      title: `${parsed.metadata.title}${stateSuffix}`,
      summary: parsed.metadata.summary,
    };
  }
  const cleanRaw = item.description.trim();
  const shortTitle = cleanRaw
    ? cleanRaw.slice(0, 80) + (cleanRaw.length > 80 ? "..." : "")
    : `Proposal ${item.id.slice(0, 8)}`;
  return {
    title: `${shortTitle}${stateSuffix}`,
    summary: cleanRaw || `Proposal ${item.id}`,
  };
}

export function buildCommunityRssXml(input: {
  communityId: string;
  communityName: string;
  communityDescription: string;
  siteOrigin: string;
  proposals: readonly RssProposalItem[];
}): string {
  const origin = input.siteOrigin.replace(/\/$/, "");
  const channelUrl = `${origin}/communities/${encodeURIComponent(input.communityId)}`;
  const feedUrl = `${channelUrl}/feed.xml`;
  const capped = input.proposals.slice(0, RSS_MAX_ITEMS);

  const itemsXml = capped
    .map((item) => {
      const { title, summary } = summarizeProposalForRss(item);
      const itemLink = `${channelUrl}/proposals/${encodeURIComponent(item.id)}`;
      const pubDateTag = item.pubDate
        ? `\n      <pubDate>${escapeXml(new Date(item.pubDate).toUTCString())}</pubDate>`
        : "";
      const stateText = item.stateLabel ? `State: ${item.stateLabel}. ` : "";
      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(itemLink)}</link>
      <guid isPermaLink="true">${escapeXml(itemLink)}</guid>
      <description>${escapeXml(`${stateText}${summary}`)}</description>${pubDateTag}
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(input.communityName)} - Governance Proposals</title>
    <link>${escapeXml(channelUrl)}</link>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(input.communityDescription)}</description>
${itemsXml}
  </channel>
</rss>
`;
}
