import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { emptyWalletProfile } from "@/lib/wallet-profile";

const mocks = vi.hoisted(() => ({ wallet: vi.fn(), save: vi.fn(), load: vi.fn() }));
vi.mock("@/context/WalletProvider", () => ({ useWallet: mocks.wallet }));
vi.mock("@/lib/wallet-profile", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/wallet-profile")>(),
  saveWalletProfile: mocks.save,
  loadWalletProfile: mocks.load,
}));

import { WalletProfileView } from "./WalletProfileView";

const ADDRESS = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

describe("WalletProfileView", () => {
  beforeEach(() => {
    mocks.save.mockReset().mockImplementation(async (_address, profile) => profile);
    mocks.load.mockReset().mockReturnValue(null);
    mocks.wallet.mockReturnValue({ address: ADDRESS, signMessage: vi.fn(), connect: vi.fn() });
  });

  it("lets the connected wallet save and clear its fields", async () => {
    render(<WalletProfileView address={ADDRESS} />);
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Short bio"), { target: { value: "Builder" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(ADDRESS, { displayName: "Ada", bio: "Builder", avatarUri: "" }, expect.any(Function)));
    expect(await screen.findByRole("heading", { name: "Ada" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear profile" }));
    await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith(ADDRESS, emptyWalletProfile, expect.any(Function)));
    expect(screen.queryByRole("heading", { name: "Ada" })).toBeNull();
  });

  it("shows a public default without another wallet's edit controls", () => {
    mocks.wallet.mockReturnValue({ address: null, signMessage: vi.fn(), connect: vi.fn() });
    render(<WalletProfileView address={ADDRESS} />);
    expect(screen.getByRole("heading", { name: "Wallet profile" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Display name")).toBeNull();
    expect(screen.getByText(`${ADDRESS.slice(0, 8)}…${ADDRESS.slice(-6)}`)).toBeInTheDocument();
  });
});
