import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import {
  defaultSponsorQuotaStore,
  evaluateFirstVoteSponsorship,
  resolveFirstVoteSponsorConfig,
} from "@/lib/voting/fee-sponsorship";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: {
    communityId?: string;
    voterAddress?: string;
    transactionXdr?: string;
  };
  try {
    body = (await request.json()) as {
      communityId?: string;
      voterAddress?: string;
      transactionXdr?: string;
    };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const communityId = body.communityId?.trim() || "default";
  const voterAddress = body.voterAddress?.trim() || "";
  const transactionXdr = body.transactionXdr?.trim() || "";

  if (!voterAddress || !StrKey.isValidEd25519PublicKey(voterAddress)) {
    return NextResponse.json(
      { ok: false, fallbackToNormal: false, error: "Invalid voter Stellar address." },
      { status: 400 },
    );
  }

  if (!transactionXdr) {
    return NextResponse.json(
      { ok: false, fallbackToNormal: false, error: "transactionXdr is required." },
      { status: 400 },
    );
  }

  const config = resolveFirstVoteSponsorConfig(process.env);
  const eligibility = evaluateFirstVoteSponsorship({
    config,
    communityId,
    voterAddress,
    store: defaultSponsorQuotaStore,
  });

  if (!eligibility.eligible) {
    const status = eligibility.reason === "mainnet_writes_blocked" ? 403 : 503;
    return NextResponse.json(
      {
        ok: false,
        fallbackToNormal: eligibility.fallbackToNormalFee,
        reason: eligibility.reason,
      },
      { status },
    );
  }

  return NextResponse.json({
    ok: true,
    sponsored: true,
    sponsorAddress: eligibility.sponsorAddress,
    sponsorLabel: eligibility.sponsorLabel,
    limit: "once_per_wallet_per_community",
  });
}
