import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { atlasCommunity } from "@/test/fixtures/communities";
import { MOCK_ACCOUNT_ALICE, MOCK_ACCOUNT_BOB, MOCK_ACCOUNT_OWNER } from "@/test-support/stellar/fixtures";
import { ClaimPanel } from "../ClaimPageView";
import { buildAllowlist, type ClaimCampaign } from "@/lib/community/claim";

const mocks = vi.hoisted(() => ({
  campaign: null as ClaimCampaign | null,
  claimed: false,
  walletAddress: "" as string,
  loadAddresses: [] as string[],
  send: vi.fn(async () => undefined),
  configure: vi.fn(async () => undefined),
  toggle: vi.fn(async () => undefined),
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => ({ address: mocks.walletAddress, connect: vi.fn(), signTransaction: vi.fn() }),
}));
vi.mock("@/lib/contracts", () => ({
  createReadOnlyNftClient: () => ({ get_owner: async () => ({ result: MOCK_ACCOUNT_OWNER }) }),
}));
vi.mock("@/lib/community/claim", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/community/claim")>(),
  getClaimLedger: async () => 10,
  loadAllowlist: async () => mocks.loadAddresses,
  createClaimClient: async () => ({
    get_claim_campaign: async () => ({ result: mocks.campaign }),
    has_claimed: async () => ({ result: mocks.claimed }),
    claim: async () => ({ signAndSend: async () => { await mocks.send(); mocks.claimed = true; if (mocks.campaign) mocks.campaign.claimed += 1; } }),
    configure_claim: async (args: { cap: number }) => ({ signAndSend: async () => { await mocks.configure(); mocks.campaign = { ...base, cap: args.cap }; } }),
    set_claim_active: async (args: { active: boolean }) => ({ signAndSend: async () => { await mocks.toggle(); if (mocks.campaign) mocks.campaign.active = args.active; } }),
  }),
}));
vi.mock("@/components/MainnetWriteGate", () => ({ mainnetWritesBlocked: () => false, MainnetWriteGate: () => null }));

const base: ClaimCampaign = { id: 1, root: null, allowlist_uri: "", token_uri: "ipfs://token", cap: 2, claimed: 0, active: true, ends_at_ledger: 100 };

beforeEach(() => { mocks.campaign = { ...base }; mocks.claimed = false; mocks.walletAddress = MOCK_ACCOUNT_ALICE; mocks.loadAddresses = []; mocks.send.mockClear(); mocks.configure.mockClear(); mocks.toggle.mockClear(); });

describe("claim page", () => {
  it("lets an eligible member claim and links to self-delegation", async () => {
    const user = userEvent.setup();
    render(<ClaimPanel community={atlasCommunity} />);
    expect(await screen.findByText("Remaining supply: 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mint my membership NFT" }));
    expect(await screen.findByText("Membership NFT claimed successfully.")).toBeInTheDocument();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: /Self-delegate/ })).toHaveAttribute("href", `/community?community=${atlasCommunity.record.id}#self-delegate`);
  });

  it("explains denial without offering a claim transaction", async () => {
    mocks.loadAddresses = [MOCK_ACCOUNT_BOB];
    mocks.campaign = { ...base, root: (await buildAllowlist(mocks.loadAddresses)).root, allowlist_uri: "ipfs://cid" };
    render(<ClaimPanel community={atlasCommunity} />);
    expect(await screen.findByText(/not on the campaign allowlist/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mint my membership NFT" })).toBeDisabled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("shows exhausted and already claimed messages", async () => {
    mocks.campaign = { ...base, claimed: 2 };
    const view = render(<ClaimPanel community={atlasCommunity} />);
    expect(await screen.findByText(/All membership claims have been taken/)).toBeInTheDocument();
    view.unmount();
    mocks.campaign = { ...base };
    mocks.claimed = true;
    render(<ClaimPanel community={atlasCommunity} />);
    expect(await screen.findByText(/already claimed in this campaign/)).toBeInTheDocument();
  });

  it("lets the current owner publish an open campaign and pause it", async () => {
    mocks.walletAddress = MOCK_ACCOUNT_OWNER;
    const user = userEvent.setup();
    render(<ClaimPanel community={atlasCommunity} />);
    await screen.findByRole("heading", { name: "Owner campaign settings" });
    await user.click(screen.getByRole("checkbox", { name: /Open claim/ }));
    await user.type(screen.getByRole("spinbutton", { name: "Claim cap" }), "3");
    await user.type(screen.getByRole("textbox", { name: "Membership token metadata URI" }), "ipfs://token");
    await user.click(screen.getByRole("button", { name: "Publish claim campaign" }));
    expect(mocks.configure).toHaveBeenCalledOnce();
    await user.click(await screen.findByRole("button", { name: "Pause campaign" }));
    expect(mocks.toggle).toHaveBeenCalledOnce();
    expect(await screen.findByText(/claim campaign is closed/i)).toBeInTheDocument();
  });
});
