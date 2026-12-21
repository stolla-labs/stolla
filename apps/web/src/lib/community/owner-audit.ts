import { canEditCommunitySettings } from "./settings";

const actions = ["settings", "transfer", "invite", "hide"] as const;
type Action = typeof actions[number];
type Entry = { actor: string; action: Action; target: string; timestamp: string };
type Address = string | null | undefined;
const account = /^G[A-Z2-7]{55}$/;
const hex = /^[a-f0-9]{64}$/i;
export const updated = "stolla:audit-updated";
function storageKey(id: string, actor: string) {
  return "stolla.audit.v1." + id.toLowerCase() + "." + actor;
}
function allowed(id: string, actor: Address, owner: Address): actor is string {
  return hex.test(id) && !!actor && account.test(actor) && canEditCommunitySettings(actor,owner);
}
function targetValid(id: string, action: Action, target: string) {
  if (typeof target !== "string") return false;
  if (action === "transfer") return account.test(target);
  if (action === "hide") return hex.test(target);
  return target === id;
}
export function readAudit(id: string, actor: Address, owner: Address): Entry[] {
  if (!allowed(id,actor,owner)) return [];
  try {
    const rows: Entry[] = JSON.parse(sessionStorage.getItem(storageKey(id,actor)) ?? "[]");
    return rows.filter(r=>r?.actor === actor && actions.includes(r.action)
      && targetValid(id,r.action,r.target) && typeof r.timestamp === "string"
      && Number.isFinite(Date.parse(r.timestamp)) && new Date(r.timestamp).toISOString() === r.timestamp)
      .map(({action,target,timestamp})=>({actor,action,target,timestamp}));
  } catch { return []; }
}
export function appendAudit(id: string, actor: Address, owner: Address, action: Action, target = id) {
  if (!allowed(id,actor,owner) || !actions.includes(action) || !targetValid(id,action,target)) return false;
  const rows = readAudit(id,actor,owner);
  rows.push({actor,action,target,timestamp:new Date().toISOString()});
  try {
    sessionStorage.setItem(storageKey(id,actor),JSON.stringify(rows));
    window.dispatchEvent(new Event(updated));
    return true;
  } catch { return false; }
}
export function exportAudit(id: string, actor: Address, owner: Address) {
  if (!allowed(id,actor,owner)) return null;
  return JSON.stringify({community:id,entries:readAudit(id,actor,owner)},null,2);
}
export function observeOwnerActions(address: Address) {
  function receive(event: Event) {
    const detail = (event as CustomEvent).detail;
    if (!detail || detail.owner !== address) return;
    if (event.type === "stolla:proposal-hidden" && detail.actor === address) {
      appendAudit(detail.community,address,detail.owner,"hide",detail.proposal);
    } else if (event.type === "stolla:invite-copied") {
      appendAudit(detail.community,address,detail.owner,"invite");
    }
  }
  window.addEventListener("stolla:proposal-hidden",receive);
  window.addEventListener("stolla:invite-copied",receive);
  return ()=>{
    window.removeEventListener("stolla:proposal-hidden",receive);
    window.removeEventListener("stolla:invite-copied",receive);
  };
}
