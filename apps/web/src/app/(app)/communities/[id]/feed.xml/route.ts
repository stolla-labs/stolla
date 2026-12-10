import { getCommunity } from "@/lib/community/registry";
import { buildCommunityRssXml, RSS_MAX_ITEMS, type RssProposalItem } from "@/lib/community/rss";
import { getProposalEvents } from "@/lib/proposal-events/query";
import { decodeProposalEvent } from "@/lib/proposal-events/decode";

export const dynamic = "force-dynamic";

function resolveOrigin(request: Request): string {
  try {
    const url = new URL(request.url);
    return url.origin;
  } catch {
    return "https://stolla.xyz";
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let detail;
  try {
    detail = await getCommunity(id);
  } catch (err: unknown) {
    return new Response(
      err instanceof Error ? err.message : "Community registry unavailable.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }

  if (detail.status === "not-found") {
    return new Response("Community not found.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (detail.status === "malformed") {
    return new Response(detail.message, {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const { community } = detail;
  const items: RssProposalItem[] = [];
  const seenIds = new Set<string>();

  try {
    let cursor: string | undefined;
    for (let page = 0; page < 5 && items.length < RSS_MAX_ITEMS; page++) {
      const eventPage = await getProposalEvents(
        community.record.governorContract,
        cursor,
      );
      for (const rawEvent of eventPage.events) {
        const decoded = decodeProposalEvent(rawEvent, {
          expectedContractId: community.record.governorContract,
        });
        if (!decoded.ok || decoded.event.kind !== "proposal_created") continue;
        const pid = decoded.event.proposalId.toLowerCase();
        if (seenIds.has(pid)) continue;
        seenIds.add(pid);
        items.push({
          id: pid,
          description: decoded.event.description,
          pubDate: rawEvent.ledgerClosedAt ?? null,
        });
        if (items.length >= RSS_MAX_ITEMS) break;
      }
      if (!eventPage.cursor || eventPage.events.length === 0) break;
      cursor = eventPage.cursor;
    }
  } catch {
    // Empty or incomplete discovery still emits a valid empty RSS feed.
  }

  const xml = buildCommunityRssXml({
    communityId: community.record.id,
    communityName:
      community.metadata?.name ?? `Community ${community.record.id.slice(0, 8)}`,
    communityDescription:
      community.metadata?.description ?? "Community governance proposals on Stolla.",
    siteOrigin: resolveOrigin(request),
    proposals: items,
  });

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
