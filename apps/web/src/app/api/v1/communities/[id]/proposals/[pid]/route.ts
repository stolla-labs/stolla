import { NextResponse } from "next/server";
import {
  loadPublicCommunityProposals,
  PUBLIC_API_CACHE_HEADERS,
  resolvePublicCommunityRoute,
} from "@/lib/api/publicReadApi";
import { parseProposalId } from "@/lib/proposals";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; pid: string }> },
) {
  const { id, pid } = await context.params;
  const resolved = await resolvePublicCommunityRoute(request, id);
  if (!resolved.ok) return resolved.response;

  if (!parseProposalId(pid)) {
    return NextResponse.json(
      { error: "Invalid proposal id." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const proposals = await loadPublicCommunityProposals(
      resolved.community.record.id,
      resolved.community.record.governorContract,
      200,
    );
    const normalizedPid = pid.toLowerCase();
    const match = proposals.find((p) => p.id === normalizedPid);
    if (!match) {
      return NextResponse.json(
        { error: "Proposal not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(match, {
      status: 200,
      headers: PUBLIC_API_CACHE_HEADERS,
    });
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
