import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hash, Keypair } from "@stellar/stellar-sdk";
import type { Update } from "@/lib/community/changes";
import { changeMessage } from "@/lib/community/changes";
import { communityRegistry, isCommunityId } from "@/lib/community/registry";
import { resolveStellarNetworkId } from "@/lib/stellarExplorer";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
function valid(input: unknown): input is Update & { signature: string } {
  const value = input as Update & { signature: string };
  const count = (n: number) => Number.isInteger(n) && n >= 0 && n <= 100000;
  return !!value && typeof value.actor === "string" && /^G[A-Z2-7]{55}$/.test(value.actor) &&
    Number.isSafeInteger(value.at) && Array.isArray(value.changes) &&
    value.changes.length > 0 && value.changes.length <= 2 &&
    value.changes.every((row) => row && (row.field === "name" || row.field === "description")
      && count(row.before) && count(row.after)) &&
    typeof value.signature === "string" && value.signature.length <= 100;
}

function directory(id: string) {
  return path.join(process.env.STOLLA_HISTORY_DIR || ".stolla-history", resolveStellarNetworkId(), id);
}

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  if (!isCommunityId(id)) return new Response(null, { status: 400 });
  const root = directory(id.toLowerCase());
  const files = await readdir(root).catch((error) => {
    if (error.code === "ENOENT") return [] as string[];
    throw error;
  });
  const latest = files.filter((name) => /^\d+\.json$/.test(name)).sort().reverse().slice(0, 100);
  const updates = await Promise.all(latest.map(async (name) =>
    JSON.parse(await readFile(path.join(root, name), "utf8"))));
  return Response.json(updates, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const input = await request.json().catch(() => null) as unknown;
  if (!isCommunityId(id) || !valid(input) || Math.abs(input.at - Date.now()) > 300000) {
    return new Response(null, { status: 400 });
  }
  const { signature, actor, at } = input;
  const update = { actor, at, changes: input.changes.map(({ field, before, after }) => ({ field, before, after })) };
  const digest = hash(Buffer.from(`Stellar Signed Message:\n${changeMessage(id, update)}`, "utf8"));
  try {
    if (!Keypair.fromPublicKey(update.actor).verify(digest, Buffer.from(signature, "base64"))) {
      return new Response(null, { status: 403 });
    }
  } catch {
    return new Response(null, { status: 403 });
  }
  const found = await communityRegistry.get(id);
  if (found.status !== "found" || found.community.record.communityOwner !== update.actor) {
    return new Response(null, { status: 403 });
  }
  const root = directory(id.toLowerCase());
  await mkdir(root, { recursive: true });
  // Exclusive creation prevents retries from duplicating a signed update.
  await writeFile(path.join(root, `${update.at}.json`), JSON.stringify(update), { flag: "wx" })
    .catch((error) => { if (error.code !== "EEXIST") throw error; });
  return new Response(null, { status: 204 });
}
