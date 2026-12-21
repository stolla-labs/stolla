import { NextResponse } from "next/server";
import {
  createLinkCode,
  disableAllReminders,
  isWalletAddress,
  normalizeCommunityIds,
  publicStatus,
  savePreferences,
  unlinkWallet,
} from "@/lib/notifications/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function walletFrom(value: unknown): string | null {
  return isWalletAddress(value) ? value : null;
}

export async function GET(request: Request) {
  const wallet = walletFrom(new URL(request.url).searchParams.get("wallet"));
  if (!wallet) {
    return json({ error: "A valid Stellar wallet address is required." }, 400);
  }
  return json(publicStatus(wallet));
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Request body must be JSON." }, 400);
  }

  const wallet = walletFrom(body.walletAddress);
  if (!wallet) {
    return json({ error: "A valid Stellar wallet address is required." }, 400);
  }

  const action = body.action;
  try {
    if (action === "create-link") {
      return json(createLinkCode(wallet, normalizeCommunityIds(body.communityIds)));
    }
    if (action === "save-preferences") {
      savePreferences(wallet, {
        events: body.events,
        quietHours: body.quietHours,
        communityIds: body.communityIds,
        enabled: body.enabled,
      });
      return json(publicStatus(wallet));
    }
    if (action === "disable-all") {
      disableAllReminders(wallet);
      return json(publicStatus(wallet));
    }
    if (action === "unlink") {
      unlinkWallet(wallet);
      return json(publicStatus(wallet));
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return json({ error: message }, 400);
  }
}
