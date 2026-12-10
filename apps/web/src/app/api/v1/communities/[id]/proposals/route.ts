import { NextResponse } from "next/server";
import {
  loadPublicCommunityProposals,
  PUBLIC_API_CACHE_HEADERS,
  resolvePublicCommunityRoute,
} from "@/lib/api/publicReadApi";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const resolved = await resolvePublicCommunityRoute(request, id);
  if (!resolved.ok) return resolved.response;

  try {
    const proposals = await loadPublicCommunityProposals(
      resolved.community.record.id,
      resolved.community.record.governorContract,
    );
    return NextResponse.json(
      {
        apiVersion: "v1",
        communityId: resolved.community.record.id,
        proposals,
      },
      { status: 200, headers: PUBLIC_API_CACHE_HEADERS },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Proposal discovery is temporarily unavailable.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
