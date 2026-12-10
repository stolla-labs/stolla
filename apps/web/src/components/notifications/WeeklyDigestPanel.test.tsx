import { StrKey } from "@stellar/stellar-sdk";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WeeklyDigestPanel } from "./WeeklyDigestPanel";

const wallet = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 52));

describe("WeeklyDigestPanel", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("captures email, verifies token, and supports one-click opt-out", async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { action?: string };
      if (body.action === "register") {
        return new Response(
          JSON.stringify({
            ok: true,
            verified: false,
            verificationToken: "verify-abc",
          }),
          { status: 200 },
        );
      }
      if (body.action === "verify") {
        return new Response(JSON.stringify({ ok: true, verified: true }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ ok: true, unsubscribed: true }), {
        status: 200,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<WeeklyDigestPanel walletAddress={wallet} />);

    fireEvent.change(screen.getByLabelText("Digest email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save digest email" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Verification token")).toHaveValue("verify-abc");
    });

    fireEvent.click(screen.getByRole("button", { name: "Verify email" }));
    await waitFor(() => {
      expect(
        screen.getByText("Email verified. Weekly governance digest is active."),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "One-click opt out" }));
    await waitFor(() => {
      expect(
        screen.getByText("Unsubscribed from weekly governance email digests."),
      ).toBeInTheDocument();
    });
  });
});
