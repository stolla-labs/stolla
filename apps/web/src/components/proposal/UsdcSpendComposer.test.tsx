import { Buffer } from "buffer";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import {
  UsdcSpendComposer,
  type ComposerActionMode,
} from "./UsdcSpendComposer";
import type { TreasurySpendDraftInput } from "@/lib/treasury/spendDraft";

const TREASURY = StrKey.encodeContract(Buffer.alloc(32, 1));
const ASSET_USDC = StrKey.encodeContract(Buffer.alloc(32, 2));
const RECIPIENT = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));

describe("UsdcSpendComposer (#490)", () => {
  it("switches to Spend USDC mode, shows human-readable summary, and surfaces validation errors", () => {
    function Harness() {
      const [mode, setMode] = useState<ComposerActionMode>("signaling");
      const [draft, setDraft] = useState<TreasurySpendDraftInput>({
        treasuryContractId: TREASURY,
        assetContractId: ASSET_USDC,
        assetSymbol: "USDC",
        recipient: "",
        amount: "",
        memo: "",
      });
      return (
        <UsdcSpendComposer
          mode={mode}
          onModeChange={setMode}
          draft={draft}
          onDraftChange={setDraft}
          showValidation
        />
      );
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Spend USDC" }));
    expect(screen.getByText(/Amount is required/i)).toBeVisible();

    fireEvent.change(screen.getByLabelText("Amount (USDC)"), {
      target: { value: "500" },
    });
    fireEvent.change(screen.getByLabelText(/Recipient address/i), {
      target: { value: RECIPIENT },
    });
    fireEvent.change(screen.getByLabelText(/Reference memo/i), {
      target: { value: "Grant batch" },
    });

    expect(screen.getByText("Action preview")).toBeVisible();
    expect(screen.getByText(/Send 500 USDC to .* after timelock \(Grant batch\)/)).toBeVisible();
    expect(screen.getByText(/USDC trustline/i)).toBeVisible();
  });
});
