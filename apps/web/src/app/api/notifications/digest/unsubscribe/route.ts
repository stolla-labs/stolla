import { NextResponse } from "next/server";
import { defaultWeeklyDigestStore } from "@/lib/notifications/weekly-digest";

export const runtime = "nodejs";

function handleUnsubscribe(token: string) {
  if (!token.trim()) {
    return NextResponse.json(
      { ok: false, error: "Unsubscribe token is required." },
      { status: 400 },
    );
  }
  const suppressed = defaultWeeklyDigestStore.unsubscribeByToken(token);
  if (!suppressed) {
    return NextResponse.json(
      { ok: false, error: "Unsubscribe token not found." },
      { status: 404 },
    );
  }
  return NextResponse.json({
    ok: true,
    unsubscribed: true,
    message: "You have been unsubscribed from future weekly governance digests.",
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return handleUnsubscribe(searchParams.get("token") ?? "");
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  let token = searchParams.get("token") ?? "";
  if (!token) {
    try {
      const body = (await request.json()) as { token?: string };
      token = body.token ?? "";
    } catch {
      // Ignore empty body when query token is absent
    }
  }
  return handleUnsubscribe(token);
}
