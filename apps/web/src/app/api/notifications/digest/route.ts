import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import {
  defaultWeeklyDigestStore,
  type DigestCommunityScope,
} from "@/lib/notifications/weekly-digest";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const walletAddress = searchParams.get("walletAddress")?.trim() ?? "";

  if (!walletAddress || !StrKey.isValidEd25519PublicKey(walletAddress)) {
    return NextResponse.json(
      { ok: false, error: "Valid walletAddress query parameter is required." },
      { status: 400 },
    );
  }

  const sub = defaultWeeklyDigestStore.getSubscription(walletAddress);
  return NextResponse.json({
    ok: true,
    subscription: sub
      ? {
          email: sub.email,
          verified: sub.verified,
          unsubscribed: sub.unsubscribed,
          scope: sub.scope,
          optedInCommunityIds: sub.optedInCommunityIds,
        }
      : null,
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const action = typeof body.action === "string" ? body.action : "";

  if (action === "verify") {
    const token = typeof body.token === "string" ? body.token : "";
    const verified = defaultWeeklyDigestStore.verifyEmailToken(token);
    if (!verified) {
      return NextResponse.json(
        { ok: false, error: "Verification token is invalid or expired." },
        { status: 400 },
      );
    }
    return NextResponse.json({
      ok: true,
      verified: verified.verified,
      email: verified.email,
    });
  }

  const walletAddress =
    typeof body.walletAddress === "string" ? body.walletAddress.trim() : "";

  if (!walletAddress || !StrKey.isValidEd25519PublicKey(walletAddress)) {
    return NextResponse.json(
      { ok: false, error: "Valid walletAddress is required." },
      { status: 400 },
    );
  }

  if (action === "register") {
    const email = typeof body.email === "string" ? body.email : "";
    const scope =
      body.scope === "memberships" ? "memberships" : ("watched_only" as DigestCommunityScope);
    const optedInCommunityIds = Array.isArray(body.optedInCommunityIds)
      ? body.optedInCommunityIds.filter((x): x is string => typeof x === "string")
      : undefined;

    try {
      const { subscription, verificationToken } =
        defaultWeeklyDigestStore.registerEmail({
          walletAddress,
          email,
          scope,
          optedInCommunityIds,
        });
      return NextResponse.json({
        ok: true,
        email: subscription.email,
        verified: subscription.verified,
        scope: subscription.scope,
        verificationToken,
      });
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Could not register email.",
        },
        { status: 400 },
      );
    }
  }

  if (action === "update_preferences") {
    const scope =
      body.scope === "memberships" || body.scope === "watched_only"
        ? body.scope
        : undefined;
    const optedInCommunityIds = Array.isArray(body.optedInCommunityIds)
      ? body.optedInCommunityIds.filter((x): x is string => typeof x === "string")
      : undefined;
    const updated = defaultWeeklyDigestStore.updatePreferences(walletAddress, {
      scope,
      optedInCommunityIds,
    });
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Register and verify an email first." },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ok: true,
      scope: updated.scope,
      optedInCommunityIds: updated.optedInCommunityIds,
    });
  }

  if (action === "unsubscribe") {
    const sub = defaultWeeklyDigestStore.getSubscription(walletAddress);
    if (!sub) {
      return NextResponse.json({ ok: true, unsubscribed: true });
    }
    defaultWeeklyDigestStore.unsubscribeByToken(sub.unsubscribeToken);
    return NextResponse.json({ ok: true, unsubscribed: true });
  }

  return NextResponse.json(
    { ok: false, error: "Unsupported action." },
    { status: 400 },
  );
}
