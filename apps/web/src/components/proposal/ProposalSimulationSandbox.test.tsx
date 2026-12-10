import { Buffer } from "buffer";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StrKey } from "@stellar/stellar-sdk";
import { ProposalSimulationSandbox } from "./ProposalSimulationSandbox";

const PROPOSER = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));

describe("ProposalSimulationSandbox (#523)", () => {
  it("renders decoded effects and fee estimate after Simulate without requesting signature", async () => {
    const onResult = vi.fn();
    render(
      <ProposalSimulationSandbox
        proposer={PROPOSER}
        targets={[PROPOSER]}
        functions={["noop"]}
        args={[[]]}
        description="Signaling proposal"
        simulateFn={async () => ({ resourceFee: 120_000 })}
        onSimulationResult={onResult}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() =>
      expect(screen.getByText(/Signaling vote only/i)).toBeVisible(),
    );
    expect(screen.getByText("0.012 XLM")).toBeVisible();
    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true, fee: "0.012 XLM (120000 stroops)" }),
    );
  });

  it("renders blocking error alert when simulation fails", async () => {
    render(
      <ProposalSimulationSandbox
        proposer={PROPOSER}
        targets={[PROPOSER]}
        functions={["noop"]}
        args={[[]]}
        description="Broken proposal"
        simulateFn={async () => {
          throw new Error("RPC network unavailable");
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
  });
});
