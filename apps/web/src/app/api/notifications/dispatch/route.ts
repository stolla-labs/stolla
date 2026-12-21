import { NextResponse } from "next/server";
import { ensureDefaultReminderChannels } from "@/lib/notifications/channels";
import { dispatchGovernanceReminder } from "@/lib/notifications/dispatcher";
import { isGovernanceReminderKind } from "@/lib/notifications/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const secret = process.env.NOTIFICATIONS_DISPATCH_SECRET?.trim();
  if (!secret) {
    return json({ error: "Reminder dispatch is not configured." }, 503);
  }
  const provided = request.headers.get("x-notifications-dispatch-secret");
  if (provided !== secret) {
    return json({ error: "Unauthorized." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Request body must be JSON." }, 400);
  }

  if (!isGovernanceReminderKind(body.kind)) {
    return json({ error: "Unknown reminder kind." }, 400);
  }
  const communityId = typeof body.communityId === "string" ? body.communityId.trim() : "";
  const proposalId = typeof body.proposalId === "string" ? body.proposalId.trim() : "";
  const communityName =
    typeof body.communityName === "string" && body.communityName.trim()
      ? body.communityName.trim()
      : "Community";
  const proposalTitle =
    typeof body.proposalTitle === "string" && body.proposalTitle.trim()
      ? body.proposalTitle.trim()
      : `Proposal ${proposalId.slice(0, 10)}`;
  const origin =
    (typeof body.origin === "string" && body.origin.trim()) ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "";

  if (!communityId || !proposalId || !origin) {
    return json(
      { error: "communityId, proposalId, and an origin (or NEXT_PUBLIC_APP_URL) are required." },
      400,
    );
  }

  ensureDefaultReminderChannels();
  const deliveries = await dispatchGovernanceReminder({
    kind: body.kind,
    communityId,
    communityName,
    proposalId,
    proposalTitle,
    origin,
  });
  return json({ deliveries });
}
