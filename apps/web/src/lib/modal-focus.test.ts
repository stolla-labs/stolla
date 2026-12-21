import { it, expect, vi } from "vitest";
import { trapModalFocus } from "./modal-focus";

it("wraps dynamic controls and blocks Escape during signing", () => {
  const root = document.createElement("div");
  const opener = document.createElement("button");
  document.body.append(opener, root);
  root.innerHTML = "<input>";
  let pending = true;
  const close = vi.fn();
  const release = trapModalFocus(root, opener, close, () => pending);
  const press = (key: string, shiftKey = false) =>
    document.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey }));
  root.append(document.createElement("button"));
  press("Tab", true);
  expect(document.activeElement).toBe(root.lastChild);
  press("Tab");
  expect(document.activeElement).toBe(root.firstChild);
  press("Escape");
  expect(close).not.toHaveBeenCalled();
  pending = false;
  press("Escape");
  expect(close).toHaveBeenCalledOnce();
  release();
  expect(document.activeElement).toBe(opener);
  root.remove();
  opener.remove();
});
