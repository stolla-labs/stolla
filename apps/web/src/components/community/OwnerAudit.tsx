"use client";
import { useSyncExternalStore } from "react";
import { exportAudit, updated } from "@/lib/community/owner-audit";

function subscribe(refresh: () => void) {
  window.addEventListener(updated,refresh);
  return () => window.removeEventListener(updated,refresh);
}
export function OwnerAudit({id,address,owner}: {
  id:string; address:string | null; owner:string | null;
}) {
  const json = useSyncExternalStore(subscribe,()=>exportAudit(id,address,owner),()=>null);
  if (!json) return null;
  const {entries} = JSON.parse(json) as {entries:ReturnType<typeof import("@/lib/community/owner-audit").readAudit>};
  return <section className="mt-6 break-all">
    <h2>Owner activity · this browser session</h2>
    <p>Local history is cleared when the tab closes. Invite links are recorded on successful copy.</p>
    {!entries.length && <p>No recorded actions.</p>}
    <ol>{entries.map((entry,i)=><li key={i}>
      <time>{entry.timestamp}</time> · {entry.actor} · {entry.action} · {entry.target}
    </li>)}</ol>
    <a className="underline" download={"audit-"+id+".json"}
      href={"data:application/json;charset=utf-8,"+encodeURIComponent(json)}>Export audit JSON</a>
  </section>;
}
