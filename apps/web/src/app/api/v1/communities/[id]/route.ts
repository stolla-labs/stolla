import { NextResponse } from "next/server";
import {
  PUBLIC_API_CACHE_HEADERS,
  resolvePublicCommunityRoute,
  sanitizePublicCommunity,
} from "@/lib/api/publicReadApi";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const resolved = await resolvePublicCommunityRoute(request, id);
  if (!resolved.ok) return resolved.response;

  return NextResponse.json(sanitizePublicCommunity(resolved.community), {
    status: 200,
    headers: PUBLIC_API_CACHE_HEADERS,
  });
}
