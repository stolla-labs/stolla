import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  shouldShowSelfDelegateNudge,
  useSelfDelegateNudge,
} from "./useSelfDelegateNudge";
import { SelfDelegateCallout } from "@/components/community/SelfDelegateCallout";

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({
    address: "GUSER1",
    signTransaction: vi.fn(),
  }),
}));

const nftMocks = vi.hoisted(() => ({
  balance: vi.fn(),
  get_votes: vi.fn(),
}));

vi.mock("@/lib/contracts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/contracts")>()),
  createReadOnlyNftClient: () => ({
    balance: nftMocks.balance,
    get_votes: nftMocks.get_votes,
  }),
}));

describe("useSelfDelegateNudge (#517)", () => {
  it("evaluates the show/hide condition matrix accurately", () => {
    expect(
      shouldShowSelfDelegateNudge({
        connected: false,
        balance: 1,
        votes: 0,
        dismissed: false,
      }),
    ).toBe(false);
    expect(
      shouldShowSelfDelegateNudge({
        connected: true,
        balance: 0,
        votes: 0,
        dismissed: false,
      }),
    ).toBe(false);
    expect(
      shouldShowSelfDelegateNudge({
        connected: true,
        balance: 1,
        votes: BigInt(1),
        dismissed: false,
      }),
    ).toBe(false);
    expect(
      shouldShowSelfDelegateNudge({
        connected: true,
        balance: 1,
        votes: BigInt(0),
        dismissed: true,
      }),
    ).toBe(false);
    expect(
      shouldShowSelfDelegateNudge({
        connected: true,
        balance: 2,
        votes: "0",
        dismissed: false,
      }),
    ).toBe(true);
  });

  it("reads contract balance/votes, shows nudge when votes == 0, and hides after self-delegate updates votes", async () => {
    nftMocks.balance.mockResolvedValue({ result: 1 });
    nftMocks.get_votes.mockResolvedValueOnce({ result: BigInt(0) });

    function Harness() {
      const nudge = useSelfDelegateNudge({
        address: "GUSER1",
        nftContractId: "CNFT1",
      });
      return (
        <div>
          <SelfDelegateCallout
            balance={nudge.balance}
            votes={nudge.votes}
            nftContractId="CNFT1"
            onDismiss={nudge.dismiss}
            dismissed={!nudge.visible}
            onDelegate={async () => {
              nftMocks.get_votes.mockResolvedValueOnce({ result: BigInt(1) });
              await nudge.refresh();
            }}
          />
        </div>
      );
    }

    render(<Harness />);
    await waitFor(() =>
      expect(screen.getByText("Activate your voting power")).toBeVisible(),
    );

    screen.getByRole("button", { name: "Delegate to myself" }).click();
    await waitFor(() =>
      expect(screen.queryByText("Activate your voting power")).toBeNull(),
    );
  });
});
