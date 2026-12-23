// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Keypair, hash } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/communities/[id]/changes/route";
import { changeMessage, summarize } from "./changes";
import { communityRegistry } from "./registry";

vi.mock("./registry", () => ({ communityRegistry: { get: vi.fn() }, isCommunityId: () => true }));

it("appends an owner update once and rejects altered data", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "settings-history-"));
  vi.stubEnv("STOLLA_HISTORY_DIR", dir);
  try {
    const key = Keypair.random();
    const actor = key.publicKey();
    const id = "a".repeat(64);
    const context = { params: Promise.resolve({ id }) };
    const changes = summarize({ name: "A", description: "" }, { name: "B", description: "" });
    const row = { actor, at: Date.now(), changes };
    const signature = key.sign(hash(Buffer.from("Stellar Signed Message:\n" + changeMessage(id, row)))).toString("base64");
    vi.mocked(communityRegistry.get).mockResolvedValue({ status: "found", community: { record: { communityOwner: actor } } } as never);
    const post = () => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ ...row, signature }) }), context);
    expect((await post()).status).toBe(204);
    expect((await post()).status).toBe(204);
    const result = await GET(new Request("http://localhost/"), context);
    expect(await result.json()).toEqual([row]);
    row.at++;
    expect((await post()).status).toBe(403);
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true });
  }
});
