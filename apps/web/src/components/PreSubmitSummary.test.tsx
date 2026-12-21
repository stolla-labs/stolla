import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PreSubmitSummary } from "./PreSubmitSummary";

describe("pre-submit summary", () => {
  it("does not confirm after a failed simulation", () => {
    const onConfirm = vi.fn();
    render(
      <PreSubmitSummary
        simulation={{ ok: false, message: "Simulation failed. The draft is unchanged." }}
        onConfirm={onConfirm}
      />,
    );
    const button = screen.getByRole("button", { name: "Confirm" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("enables confirm after a successful simulation", () => {
    const onConfirm = vi.fn();
    render(
      <PreSubmitSummary
        simulation={{ ok: true, message: "Simulation succeeded.", fee: "0.01 XLM", signers: ["GABC"] }}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.getByText("Estimated fee 0.01 XLM")).toBeTruthy();
  });

  it("keeps confirm disabled while an extra lock is active", () => {
    const onConfirm = vi.fn();
    render(
      <PreSubmitSummary
        simulation={{ ok: true, message: "Simulation succeeded." }}
        onConfirm={onConfirm}
        confirmDisabled
      />,
    );
    const button = screen.getByRole("button", { name: "Confirm" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows decoded effects and a warning for an unrecognized call", () => {
    render(
      <PreSubmitSummary
        simulation={{
          ok: true,
          message: "Simulation succeeded.",
          effects: ["Unrecognized call to upgrade on CABC (1 arguments)."],
          warning: "Review the target and arguments before confirming.",
        }}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByText(/Unrecognized call to upgrade/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Review the target and arguments/);
  });
});
