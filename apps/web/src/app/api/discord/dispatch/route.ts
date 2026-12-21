import { NextResponse } from "next/server";
import { getCommunityList } from "@/lib/discord-alerts/community-access";
import { dispatchProposalAlerts } from "@/lib/discord-alerts/dispatch";
import { redactSecrets } from "@/lib/discord-alerts/redact";
import {
  appBaseUrlFromEnv,
  dispatchSecretFromEnv,
  encryptionKeyFromEnv,
  getWebhookStore,
  loadDispatchIndex,
} from "@/lib/discord-alerts/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json(
    { error: { kind: "unauthorized", message: "Dispatch secret is missing or invalid." } },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const secret = dispatchSecretFromEnv();
  const header = request.headers.get("authorization") ?? "";
  if (!secret || header !== `Bearer ${secret}`) {
    return unauthorized();
  }

  const key = encryptionKeyFromEnv();
  if (!key) {
    return NextResponse.json(
      {
        error: {
          kind: "config",
          message: "Discord webhook storage is not configured. Set DISCORD_WEBHOOK_ENCRYPTION_KEY.",
        },
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const [store, snapshot, communities] = await Promise.all([
      getWebhookStore(),
      loadDispatchIndex(),
      getCommunityList()(),
    ]);
    const result = await dispatchProposalAlerts({
      store,
      snapshot,
      communities,
      encryptionKey: key,
      appBaseUrl: appBaseUrlFromEnv(),
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = redactSecrets(
      error instanceof Error ? error.message : "Discord dispatch failed.",
    );
    return NextResponse.json(
      { error: { kind: "dispatch", message } },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
