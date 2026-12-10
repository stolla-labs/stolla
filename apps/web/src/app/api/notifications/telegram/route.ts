import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import {
  defaultTelegramReminderStore,
  type TelegramReminderPreferences,
} from "@/lib/notifications/telegram-reminders";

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

  const link = defaultTelegramReminderStore.getLink(walletAddress);
  const preferences = defaultTelegramReminderStore.getPreferences(walletAddress);

  return NextResponse.json({
    ok: true,
    linked: Boolean(link),
    chatIdMasked: link ? `***${link.chatId.slice(-4)}` : null,
    preferences,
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

  // Telegram Bot webhook payload shape
  const message = body.message as
    | { chat?: { id?: number | string }; text?: string }
    | undefined;
  if (message?.chat?.id !== undefined && typeof message.text === "string") {
    const result = defaultTelegramReminderStore.handleTelegramCommand({
      chatId: String(message.chat.id),
      text: message.text,
    });
    return NextResponse.json(result);
  }

  const action = typeof body.action === "string" ? body.action : "";
  const walletAddress =
    typeof body.walletAddress === "string" ? body.walletAddress.trim() : "";

  if (!walletAddress || !StrKey.isValidEd25519PublicKey(walletAddress)) {
    return NextResponse.json(
      { ok: false, error: "Valid walletAddress is required." },
      { status: 400 },
    );
  }

  if (action === "create_link") {
    const { code, expiresAtMs } =
      defaultTelegramReminderStore.createLinkCode(walletAddress);
    const botUsername = process.env.TELEGRAM_BOT_USERNAME || "StollaVoteBot";
    return NextResponse.json({
      ok: true,
      code,
      expiresAtMs,
      botUrl: `https://t.me/${botUsername}?start=${code}`,
    });
  }

  if (action === "update_preferences") {
    const preferencesPatch = (body.preferences ?? {}) as Partial<TelegramReminderPreferences>;
    const preferences = defaultTelegramReminderStore.updatePreferences(
      walletAddress,
      preferencesPatch,
    );
    return NextResponse.json({ ok: true, preferences });
  }

  if (action === "disable_all") {
    const preferences =
      defaultTelegramReminderStore.disableAllReminders(walletAddress);
    return NextResponse.json({ ok: true, preferences });
  }

  return NextResponse.json(
    { ok: false, error: "Unsupported action." },
    { status: 400 },
  );
}
