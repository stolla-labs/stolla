import { StrKey } from "@stellar/stellar-sdk";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulkInviteCsvPanel } from "./BulkInviteCsvPanel";

const addr1 = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 11));
const addr2 = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 12));

describe("BulkInviteCsvPanel", () => {
  afterEach(() => {
    cleanup();
  });

  it("validates mixed valid and invalid rows in dry-run mode without invoking onExecuteOne", () => {
    const onExecuteOne = vi.fn(async () => {});
    render(<BulkInviteCsvPanel disabled={false} onExecuteOne={onExecuteOne} />);

    fireEvent.change(screen.getByLabelText("CSV wallet list"), {
      target: { value: `address,note\n${addr1},ok\nnot-a-key,broken\n${addr2},also-ok` },
    });

    fireEvent.click(screen.getByRole("button", { name: "Preview dry run" }));

    expect(onExecuteOne).not.toHaveBeenCalled();
    expect(screen.getByText("Valid rows: 2")).toBeInTheDocument();
    expect(screen.getByText("Invalid rows: 1")).toBeInTheDocument();
    expect(screen.getByText(/Row 3: Invalid Stellar public key: not-a-key/)).toBeInTheDocument();
  });

  it("handles partial failure and retries only failed rows without duplicating successes", async () => {
    let failSecond = true;
    const onExecuteOne = vi.fn(async (address: string) => {
      if (address === addr2 && failSecond) {
        throw new Error("tx declined");
      }
    });

    render(<BulkInviteCsvPanel disabled={false} onExecuteOne={onExecuteOne} />);

    fireEvent.change(screen.getByLabelText("CSV wallet list"), {
      target: { value: `${addr1}\n${addr2}` },
    });
    fireEvent.click(screen.getByLabelText("Dry-run validation mode"));
    fireEvent.click(screen.getByRole("button", { name: "Run valid rows" }));

    await waitFor(() => {
      expect(screen.getByText("Succeeded: 1")).toBeInTheDocument();
      expect(screen.getByText("Failed: 1")).toBeInTheDocument();
    });
    expect(onExecuteOne).toHaveBeenCalledTimes(2);
    expect(screen.getByText("tx declined")).toBeInTheDocument();

    failSecond = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry failed (1)" }));

    await waitFor(() => {
      expect(screen.getByText("Succeeded: 2")).toBeInTheDocument();
      expect(screen.getByText("Failed: 0")).toBeInTheDocument();
    });
    expect(onExecuteOne).toHaveBeenCalledTimes(3);
    expect(onExecuteOne).toHaveBeenLastCalledWith(addr2);
  });
});
