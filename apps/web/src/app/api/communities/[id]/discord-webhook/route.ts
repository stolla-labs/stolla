import { NextResponse } from "next/server";
import { isCommunityId } from "@/lib/community/registry";
import {
  getCommunityLookup,
  ownerAddressFromRequest,
} from "@/lib/discord-alerts/community-access";
import { postDiscordWebhook } from "@/lib/discord-alerts/discord-client";
import { encryptWebhookUrl, decryptWebhookUrl } from "@/lib/discord-alerts/crypto";
import { parseEventToggles } from "@/lib/discord-alerts/events";
import { buildTestPingPayload } from "@/lib/discord-alerts/payload";
import {
  settingsRateLimiter,
  testPingRateLimiter,
} from "@/lib/discord-alerts/rate-limit";
import { containsDiscordWebhookSecret, redactSecrets } from "@/lib/discord-alerts/redact";
import {
  appBaseUrlFromEnv,
  encryptionKeyFromEnv,
  getWebhookStore,
  loadDispatchIndex,
} from "@/lib/discord-alerts/runtime";
import { publicStatusFromRecord } from "@/lib/discord-alerts/store";
import { parseDiscordWebhookUrl } from "@/lib/discord-alerts/webhook-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  const payload = containsDiscordWebhookSecret(body)
    ? { error: { kind: "internal", message: "Response redacted." } }
    : body;
  return NextResponse.json(payload, { status, headers: NO_STORE });
}

function errorResponse(status: number, kind: string, message: string) {
  return json({ error: { kind, message: redactSecrets(message) } }, status);
}

async function requireOwner(request: Request, communityId: string) {
  if (!isCommunityId(communityId)) {
    return { error: errorResponse(404, "not_found", "Community not found.") };
  }
  let community;
  try {
    community = await getCommunityLookup()(communityId);
  } catch (error) {
    return {
      error: errorResponse(
        503,
        "registry",
        error instanceof Error
          ? error.message
          : "The community registry is unavailable.",
      ),
    };
  }
  if (!community) {
    return { error: errorResponse(404, "not_found", "Community not found.") };
  }
  const owner = ownerAddressFromRequest(request);
  if (!owner || owner !== community.owner) {
    return {
      error: errorResponse(403, "forbidden", "Only the community owner can manage Discord alerts."),
    };
  }
  return { community };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await requireOwner(request, id);
  if ("error" in access && access.error) return access.error;

  const store = await getWebhookStore();
  return json(publicStatusFromRecord(store.get(id)));
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await requireOwner(request, id);
  if ("error" in access && access.error) return access.error;
  const community = access.community!;

  if (!settingsRateLimiter.tryAcquire(`put:${community.id}`)) {
    return errorResponse(429, "rate_limited", "Too many webhook updates. Retry in a minute.");
  }

  const key = encryptionKeyFromEnv();
  if (!key) {
    return errorResponse(
      503,
      "config",
      "Discord webhook storage is not configured. Set DISCORD_WEBHOOK_ENCRYPTION_KEY.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "validation", "Send a JSON body.");
  }
  if (!body || typeof body !== "object") {
    return errorResponse(400, "validation", "Send a JSON body.");
  }
  const input = body as { webhookUrl?: unknown; events?: unknown };
  const events = parseEventToggles(input.events);
  if (!events) {
    return errorResponse(400, "validation", "Event toggles must be boolean flags.");
  }

  const store = await getWebhookStore();
  const existing = store.get(community.id);
  let encrypted = existing
    ? { ciphertext: existing.ciphertext, iv: existing.iv, tag: existing.tag }
    : null;

  if (typeof input.webhookUrl === "string" && input.webhookUrl.trim()) {
    const parsed = parseDiscordWebhookUrl(input.webhookUrl);
    if (!parsed) {
      return errorResponse(
        400,
        "validation",
        "Enter a Discord webhook URL from discord.com or discordapp.com.",
      );
    }
    encrypted = encryptWebhookUrl(parsed.toString(), key);
  }

  if (!encrypted) {
    return errorResponse(400, "validation", "Add a Discord webhook URL before saving.");
  }

  let alertFromLedger = existing?.alertFromLedger ?? 0;
  if (!existing) {
    try {
      const snapshot = await loadDispatchIndex();
      alertFromLedger = snapshot.indexedThroughLedger ?? 0;
    } catch {
      alertFromLedger = 0;
    }
  }

  await store.save(community.id, {
    ...encrypted,
    events,
    alertFromLedger,
    updatedAt: new Date().toISOString(),
  });

  return json(publicStatusFromRecord(store.get(community.id)));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await requireOwner(request, id);
  if ("error" in access && access.error) return access.error;
  const community = access.community!;

  if (!settingsRateLimiter.tryAcquire(`delete:${community.id}`)) {
    return errorResponse(429, "rate_limited", "Too many webhook updates. Retry in a minute.");
  }

  const store = await getWebhookStore();
  await store.remove(community.id);
  return json(publicStatusFromRecord(null));
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const access = await requireOwner(request, id);
  if ("error" in access && access.error) return access.error;
  const community = access.community!;

  if (!testPingRateLimiter.tryAcquire(`test:${community.id}`)) {
    return errorResponse(429, "rate_limited", "Wait 30 seconds before sending another test ping.");
  }

  const key = encryptionKeyFromEnv();
  if (!key) {
    return errorResponse(
      503,
      "config",
      "Discord webhook storage is not configured. Set DISCORD_WEBHOOK_ENCRYPTION_KEY.",
    );
  }

  const store = await getWebhookStore();
  const stored = store.get(community.id);
  if (!stored) {
    return errorResponse(400, "validation", "Save a Discord webhook URL before sending a test ping.");
  }

  let webhookUrl: string;
  try {
    webhookUrl = decryptWebhookUrl(stored, key);
  } catch {
    return errorResponse(500, "internal", "The stored webhook could not be decrypted.");
  }

  const posted = await postDiscordWebhook({
    webhookUrl,
    payload: buildTestPingPayload(appBaseUrlFromEnv(), community.id, community.name),
  });

  if (!posted.ok) {
    return errorResponse(
      posted.status === 429 ? 429 : 502,
      posted.status === 429 ? "rate_limited" : "discord",
      posted.message,
    );
  }

  return json({ ok: true, status: posted.status });
}
