"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { canEditCommunitySettings } from "@/lib/community/settings";
import type { Community } from "@/lib/community/types";

type Note = { actor: string; at: string };
type Index = Record<string, Note>;
const changed = "stolla:visibility";
const key = (id: string) => "stolla.hidden.v1." + id.toLowerCase();
function subscribe(fn: () => void) {
  window.addEventListener(changed, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(changed, fn);
    window.removeEventListener("storage", fn);
  };
}
function read(id: string) {
  try { return localStorage.getItem(key(id)) ?? "{}"; }
  catch { return "{}"; }
}
function parse(raw: string): Index {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw) as Index).filter(([id,n]) =>
      /^[a-f0-9]{64}$/.test(id) && typeof n?.actor === "string" && typeof n.at === "string"));
  } catch { return {}; }
}
export function updateVisibility(record: Community["record"], viewer: string | null | undefined,
  proposal: string, hide: boolean) {
  if (!viewer || !canEditCommunitySettings(viewer,record.communityOwner) || !/^[a-f0-9]{64}$/i.test(proposal)) return false;
  const id = proposal.toLowerCase();
  const index = parse(read(record.id));
  if (hide) index[id] = {actor:viewer, at:new Date().toISOString()};
  else delete index[id];
  try { localStorage.setItem(key(record.id),JSON.stringify(index)); }
  catch { return false; }
  window.dispatchEvent(new Event(changed));
  if (hide) window.dispatchEvent(new CustomEvent("stolla:proposal-hidden",{
    detail:{community:record.id, actor:viewer, owner:record.communityOwner, proposal:id}
  }));
  return true;
}
export function useVisibility(id: string) {
  const raw = useSyncExternalStore(subscribe,()=>read(id),()=>"{}");
  const index = useMemo(()=>parse(raw),[raw]);
  const [show,setShow] = useState(false);
  return {
    index,
    visible: useCallback(({id}: {id:string}) => show || !Object.hasOwn(index,id.toLowerCase()), [show,index]),
    toggle: <label className="block my-3"><input type="checkbox" checked={show}
      onChange={event=>setShow(event.target.checked)}/> Show hidden</label>
  };
}
export function Moderation({record,viewer,proposal}: {
  record: Community["record"]; viewer?: string | null; proposal:string;
}) {
  const {index} = useVisibility(record.id);
  const note = index[proposal.toLowerCase()];
  const [failed,setFailed] = useState(false);
  if (!/^[a-f0-9]{64}$/i.test(proposal)) return null;
  return <section className="mx-auto max-w-3xl break-all px-4">
    {note && <p role="status">Hidden by owner on this device · {note.actor} · {note.at}</p>}
    {canEditCommunitySettings(viewer,record.communityOwner) &&
      <button type="button" className="underline" onClick={()=>setFailed(!updateVisibility(record,viewer,proposal,!note))}>
        {note ? "Restore proposal" : "Hide proposal on this device"}
      </button>}
    {failed && <p role="alert">Could not save visibility.</p>}
  </section>;
}
