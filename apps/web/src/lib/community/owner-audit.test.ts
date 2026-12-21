import { it, expect, beforeEach } from "vitest";
import { appendAudit, readAudit, exportAudit, observeOwnerActions } from "./owner-audit";
const owner = "G"+"A".repeat(55);
const other = "G"+"B".repeat(55);
const id = "a".repeat(64);
beforeEach(()=>sessionStorage.clear());
it("scopes reads, writes and downloads to the current community owner",()=>{
  expect(appendAudit(id,other,owner,"settings")).toBe(false);
  expect(appendAudit(id,owner,owner,"settings")).toBe(true);
  expect(appendAudit(id,owner,owner,"transfer",other)).toBe(true);
  expect(readAudit(id,owner,owner).map(r=>r.action)).toEqual(["settings","transfer"]);
  expect(readAudit("b".repeat(64),owner,owner)).toEqual([]);
  expect(readAudit(id,other,owner)).toEqual([]);
  expect(exportAudit(id,other,owner)).toBeNull();
});
it("captures successful events without invite secrets or private keys",()=>{
  const cleanup = observeOwnerActions(owner);
  const detail = {community:id,actor:owner,owner,proposal:"f".repeat(64),invite:"secret"};
  for(const name of ["stolla:invite-copied","stolla:proposal-hidden"]) {
    window.dispatchEvent(new CustomEvent(name,{detail}));
  }
  cleanup();
  expect(appendAudit(id,owner,owner,"transfer","S"+"A".repeat(55))).toBe(false);
  const json = exportAudit(id,owner,owner)!;
  expect(json).not.toContain("secret");
  expect(JSON.parse(json).entries).toHaveLength(2);
});
