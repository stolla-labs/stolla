import { expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { Community } from "@/lib/community/types";
import { Moderation, useVisibility, updateVisibility } from "./proposal-visibility";
const record = {id:"test",communityOwner:"owner"} as Community["record"];
const proposal = "a".repeat(64);
function List() {
  const {toggle,visible} = useVisibility(record.id);
  return <>{toggle}{visible({id:proposal}) && <p>Result</p>}</>;
}
it("rejects non-owners",()=>{
  expect(updateVisibility(record,"other",proposal,true)).toBe(false);
});
it("hides by default but retains direct access and restores",()=>{
  expect(updateVisibility(record,"owner",proposal,true)).toBe(true);
  render(<><List/><Moderation record={record} viewer="owner" proposal={proposal}/></>);
  expect(screen.queryByText("Result")).toBeNull();
  expect(screen.getByText(/Hidden by owner/)).toBeVisible();
  fireEvent.click(screen.getByLabelText("Show hidden"));
  expect(screen.getByText("Result")).toBeVisible();
  fireEvent.click(screen.getByText("Restore proposal"));
  expect(screen.queryByText(/Hidden by owner/)).toBeNull();
});
