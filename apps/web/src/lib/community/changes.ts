import { resolveStellarNetworkId } from "@/lib/stellarExplorer";
import type { CommunitySettingsDraft } from "./settings";

const fields = ["name", "description"] as const;
export type Change = { field: typeof fields[number]; before: number; after: number };
export type Update = { actor: string; at: number; changes: Change[] };

// Never copy arbitrary owner text, credentials or links into the public history.
export function summarize(before: CommunitySettingsDraft, after: CommunitySettingsDraft): Change[] {
  return fields.filter((field) => before[field] !== after[field]).map((field) => ({
    field, before: Array.from(before[field]).length, after: Array.from(after[field]).length,
  }));
}

export function changeMessage(id: string, update: Update) {
  return JSON.stringify({ purpose: "Stolla public settings history v1", network: resolveStellarNetworkId(),
    community: id, actor: update.actor, at: update.at, changes: update.changes });
}

export async function publishChanges(id: string, update: Update,
  sign: (text: string) => Promise<{ signedMessage: string }>) {
  if (!update.changes.length) return;
  const { signedMessage } = await sign(changeMessage(id, update));
  const response = await fetch(`/api/communities/${id}/changes`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...update, signature: signedMessage }),
  });
  if (!response.ok) throw new Error("Could not record the public change summary");
}
