import { NextResponse } from "next/server";
import { getCommunity } from "@/lib/community/registry";
import type { Community } from "@/lib/community/types";
import { parseProposalDescription } from "@/lib/proposal-metadata";
import { decodeProposalEvent } from "@/lib/proposal-events/decode";
import { getProposalEvents } from "@/lib/proposal-events/query";

export const PUBLIC_API_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
} as const;

export type PublicCommunityDto = {
  apiVersion: "v1";
  id: string;
  name: string;
  description: string;
  activity: string;
  contracts: {
    nftContract: string;
    governorContract: string;
    timelockContract: string | null;
  };
  governance: {
    votingDelay: number | null;
    votingPeriod: number | null;
    proposalThreshold: string | null;
    quorum: string | null;
  };
  externalLinks: Array<{ label: string; url: string }>;
};

export type PublicProposalDto = {
  apiVersion: "v1";
  id: string;
  communityId: string;
  governorContract: string;
  proposer: string;
  voteSnapshot: number;
  voteEnd: number;
  title: string | null;
  summary: string | null;
  body: string;
  discussionUrl: string | null;
  ledgerClosedAt: string | null;
};

type RateBucket = { count: number; resetAt: number };
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;
const rateBuckets = new Map<string, RateBucket>();

export function resetPublicApiRateLimits() {
  rateBuckets.clear();
}

export function checkPublicApiRateLimit(
  request: Request,
  limit = RATE_MAX_REQUESTS,
  nowMs = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const forwarded = request.headers.get("x-forwarded-for");
  const clientKey = forwarded?.split(",")[0]?.trim() || "global";
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || nowMs >= bucket.resetAt) {
    rateBuckets.set(clientKey, { count: 1, resetAt: nowMs + RATE_WINDOW_MS });
    return { allowed: true };
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000)),
    };
  }
  bucket.count += 1;
  return { allowed: true };
}

export function tooManyRequestsResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: "Rate limit exceeded. Try again shortly." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * Strips any internal/operator fields and projects only explicit public
 * registry and metadata fields.
 */
export function sanitizePublicCommunity(community: Community): PublicCommunityDto {
  const { record, metadata, governance } = community;
  return {
    apiVersion: "v1",
    id: record.id,
    name: metadata?.name ?? `Community ${record.id.slice(0, 8)}`,
    description: metadata?.description ?? "",
    activity: community.activity ?? "active",
    contracts: {
      nftContract: record.nftContract,
      governorContract: record.governorContract,
      timelockContract: record.timelockContract ?? null,
    },
    governance: {
      votingDelay: governance.votingDelay,
      votingPeriod: governance.votingPeriod,
      proposalThreshold: governance.proposalThreshold,
      quorum: governance.quorum,
    },
    externalLinks: (metadata?.externalLinks ?? []).map((link) => ({
      label: link.label,
      url: link.url,
    })),
  };
}

export function sanitizePublicProposal(input: {
  proposalId: string;
  communityId: string;
  governorContract: string;
  proposer: string;
  voteSnapshot: number;
  voteEnd: number;
  description: string;
  ledgerClosedAt: string | null;
}): PublicProposalDto {
  const parsed = parseProposalDescription(input.description);
  if (parsed.kind === "versioned") {
    return {
      apiVersion: "v1",
      id: input.proposalId.toLowerCase(),
      communityId: input.communityId,
      governorContract: input.governorContract,
      proposer: input.proposer,
      voteSnapshot: input.voteSnapshot,
      voteEnd: input.voteEnd,
      title: parsed.metadata.title,
      summary: parsed.metadata.summary,
      body: parsed.metadata.body,
      discussionUrl: parsed.metadata.discussionUrl,
      ledgerClosedAt: input.ledgerClosedAt,
    };
  }
  return {
    apiVersion: "v1",
    id: input.proposalId.toLowerCase(),
    communityId: input.communityId,
    governorContract: input.governorContract,
    proposer: input.proposer,
    voteSnapshot: input.voteSnapshot,
    voteEnd: input.voteEnd,
    title: null,
    summary: null,
    body: input.description,
    discussionUrl: null,
    ledgerClosedAt: input.ledgerClosedAt,
  };
}

export async function resolvePublicCommunityRoute(
  request: Request,
  id: string,
): Promise<
  | { ok: true; community: Community }
  | { ok: false; response: NextResponse }
> {
  const rate = checkPublicApiRateLimit(request);
  if (!rate.allowed) {
    return { ok: false, response: tooManyRequestsResponse(rate.retryAfterSeconds) };
  }

  let detail;
  try {
    detail = await getCommunity(id);
  } catch (err: unknown) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Community registry temporarily unavailable.",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  if (detail.status === "not-found") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Community not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  if (detail.status === "malformed") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: detail.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  return { ok: true, community: detail.community };
}

export async function loadPublicCommunityProposals(
  communityId: string,
  governorContract: string,
  maxItems = 50,
): Promise<PublicProposalDto[]> {
  const items: PublicProposalDto[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;

  for (let page = 0; page < 5 && items.length < maxItems; page++) {
    const eventPage = await getProposalEvents(governorContract, cursor);
    for (const rawEvent of eventPage.events) {
      const decoded = decodeProposalEvent(rawEvent, {
        expectedContractId: governorContract,
      });
      if (!decoded.ok || decoded.event.kind !== "proposal_created") continue;
      const pid = decoded.event.proposalId.toLowerCase();
      if (seen.has(pid)) continue;
      seen.add(pid);
      items.push(
        sanitizePublicProposal({
          proposalId: pid,
          communityId,
          governorContract,
          proposer: decoded.event.proposer,
          voteSnapshot: decoded.event.voteSnapshot,
          voteEnd: decoded.event.voteEnd,
          description: decoded.event.description,
          ledgerClosedAt: rawEvent.ledgerClosedAt ?? null,
        }),
      );
      if (items.length >= maxItems) break;
    }
    if (!eventPage.cursor || eventPage.events.length === 0) break;
    cursor = eventPage.cursor;
  }

  return items;
}
