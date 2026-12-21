import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  useWallet: vi.fn(),
  createGovernorClient: vi.fn(),
  storeProposalId: vi.fn(),
  useProposalDiscovery: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: mocks.useWallet,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/proposals",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/contracts", () => ({
  createGovernorClient: mocks.createGovernorClient,
  storeProposalId: mocks.storeProposalId,
}));

vi.mock("@/lib/stellar", () => ({
  config: {
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: "Test SDF Network ; September 2015",
  },
  contractIds: { governor: "CGOVERNOR" },
  activeCapabilities: { privilegedWrites: { available: true } },
  requireContractIds: () => ({ governor: "CGOVERNOR" }),
}));

vi.mock("@/hooks/useProposalDiscovery", () => ({
  useProposalDiscovery: mocks.useProposalDiscovery,
}));

import ProposalsPage from "@/app/(app)/proposals/page";
import { serializeProposalMetadata } from "@/lib/proposal-metadata";
import { PROPOSE_COOLDOWN_ANNOUNCEMENT } from "@/hooks/useProposeCooldown";
import { PROPOSE_ERROR_COPY } from "@/lib/proposals/proposeErrors";

const PROPOSAL_ID = "ab".repeat(32);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function ensureCreateOpen() {
  if (
    !screen.queryByRole("textbox", { name: "Title (required)" })
  ) {
    fireEvent.click(screen.getByRole("button", { name: "New proposal" }));
  }
}

function fillDescription(value = "  Fund the grants program  ") {
  ensureCreateOpen();
  fireEvent.change(screen.getByRole("textbox", { name: "Title (required)" }), {
    target: { value },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Summary (required)" }), {
    target: { value: "Approve the community grants program." },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Body (required)" }), {
    target: { value: "Fund reviewed grants from the community treasury." },
  });
}

describe("ProposalsPage create lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refresh.mockResolvedValue(true);
    mocks.useWallet.mockReturnValue({
      address: "GWALLET",
      signTransaction: vi.fn(),
      isConnecting: false,
    });
    mocks.useProposalDiscovery.mockReturnValue({
      proposals: [],
      proposalIds: [],
      loading: false,
      error: null,
      empty: true,
      refresh: mocks.refresh,
    });
    mocks.createGovernorClient.mockReturnValue({
      propose: vi.fn(),
      proposal_state: vi.fn(),
    });
  });

  it("collapses the create form and explains the disconnected state", async () => {
    mocks.useWallet.mockReturnValue({
      address: null,
      signTransaction: vi.fn(),
      isConnecting: false,
    });

    render(<ProposalsPage />);

    // Collapsed by default: fields hidden, toggle visible, order stable.
    expect(
      screen.getByRole("button", { name: "New proposal" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "Title (required)" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Connect your wallet to create a proposal."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/For community-scoped proposals/),
    ).toBeInTheDocument();

    const createButton = screen.getByRole("button", {
      name: "Simulate proposal",
    });
    expect(createButton).toBeDisabled();
    expect(createButton).toHaveAttribute(
      "aria-describedby",
      "create-proposal-disabled-reason",
    );

    fireEvent.click(screen.getByRole("button", { name: "New proposal" }));
    expect(
      screen.getByRole("textbox", { name: "Title (required)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Simulate proposal" }),
    ).toBeDisabled();
  });

  it("does not call propose when disconnected or description is blank", async () => {
    const propose = vi.fn();
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });
    mocks.useWallet.mockReturnValue({
      address: null,
      signTransaction: vi.fn(),
      isConnecting: false,
    });

    const { unmount } = render(<ProposalsPage />);
    expect(
      screen.getByRole("button", { name: "Simulate proposal" }),
    ).toBeDisabled();
    expect(propose).not.toHaveBeenCalled();
    unmount();

    mocks.useWallet.mockReturnValue({
      address: "GWALLET",
      signTransaction: vi.fn(),
      isConnecting: false,
    });
    render(<ProposalsPage />);

    ensureCreateOpen();
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    expect(
      await screen.findByText("Title is required."),
    ).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();

    fillDescription("   ");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    expect(
      await screen.findByText("Title is required."),
    ).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
  });

  it("blocks invalid discussion URLs before simulation", async () => {
    const propose = vi.fn();
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription();
    fireEvent.change(
      screen.getByRole("textbox", { name: "Discussion link (optional)" }),
      { target: { value: "http://insecure.example/topic" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(
      await screen.findByText(
        /Discussion link must be an HTTPS URL without embedded credentials/i,
      ),
    ).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
  });

  it("shows lifecycle stages, clears form on success, and refreshes discovery", async () => {
    const signGate = deferred<void>();
    const sendGate = deferred<{ result: Uint8Array; hash: string }>();
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign: () => signGate.promise,
      send: () => sendGate.promise,
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription();
    const button = screen.getByRole("button", { name: "Simulate proposal" });
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      await screen.findByText("Waiting for wallet approval…"),
    ).toBeInTheDocument();
    expect(propose).toHaveBeenCalledTimes(1);
    expect(propose).toHaveBeenCalledWith({
      targets: ["GWALLET"],
      functions: ["noop"],
      args: [[]],
      description: serializeProposalMetadata({
        title: "Fund the grants program",
        summary: "Approve the community grants program.",
        body: "Fund reviewed grants from the community treasury.",
        discussionUrl: null,
      }),
      proposer: "GWALLET",
    });
    expect(button).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue(
      "  Fund the grants program  ",
    );

    await act(async () => {
      signGate.resolve();
    });
    expect(
      await screen.findByText("Confirming on ledger…"),
    ).toBeInTheDocument();

    await act(async () => {
      sendGate.resolve({
        result: Uint8Array.from(Buffer.from(PROPOSAL_ID, "hex")),
        hash: "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
      });
    });

    expect(
      await screen.findByText(/Proposal created/i, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Propose confirmed")).toBeInTheDocument();
    expect(mocks.storeProposalId).toHaveBeenCalledWith(PROPOSAL_ID);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue("");
    });
  });

  it("preserves description after wallet rejection", async () => {
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign: async () => {
        throw new Error("User rejected the request");
      },
      send: vi.fn(),
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Keep this draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      (await screen.findAllByText(/rejected the wallet request/i)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue(
      "Keep this draft",
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("preserves description after simulation failure", async () => {
    const propose = vi
      .fn()
      .mockRejectedValue(new Error("simulation failed: insufficient balance"));
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Sim failure draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(
      (await screen.findAllByText(/could not be simulated/i)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue(
      "Sim failure draft",
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
  });

  it("previews effects and fees without a signature, then invalidates the preview on edit", async () => {
    const sign = vi.fn().mockResolvedValue(undefined);
    const send = vi.fn();
    mocks.createGovernorClient.mockReturnValue({
      propose: vi.fn().mockResolvedValue({
        simulation: { transactionData: {}, minResourceFee: "100000" },
        sign,
        send,
      }),
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Initial draft");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    expect(screen.getByText(/Estimated fee 0.01 XLM/)).toBeInTheDocument();
    expect(screen.getByText(/Signaling vote only.*moves no funds/)).toBeInTheDocument();
    expect(sign).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Title (required)" }), {
      target: { value: "Edited draft" },
    });
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    expect(sign).not.toHaveBeenCalled();
  });

  it("blocks a Governor simulation error and keeps the draft", async () => {
    mocks.createGovernorClient.mockReturnValue({
      propose: vi.fn().mockRejectedValue(new Error("HostError: Error(Contract, #5002)")),
      proposal_state: vi.fn(),
    });
    render(<ProposalsPage />);
    fillDescription("Keep my draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    expect(
      await screen.findByText(PROPOSE_ERROR_COPY.threshold),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue("Keep my draft");
  });

  it("discards an in-flight preview after the draft changes or the wallet changes", async () => {
    const pending = deferred<{
      simulation: { transactionData: object; minResourceFee: string };
      sign: () => Promise<void>;
      send: () => Promise<void>;
    }>();
    mocks.createGovernorClient.mockReturnValue({
      propose: vi.fn().mockReturnValue(pending.promise),
      proposal_state: vi.fn(),
    });
    const view = render(<ProposalsPage />);
    fillDescription("First version");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Title (required)" }), {
      target: { value: "Second version" },
    });
    await act(async () => {
      pending.resolve({
        simulation: { transactionData: {}, minResourceFee: "100000" },
        sign: async () => undefined,
        send: async () => undefined,
      });
    });
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();

    mocks.createGovernorClient.mockReturnValue({
      propose: vi.fn().mockResolvedValue({
        simulation: { transactionData: {}, minResourceFee: "100000" },
        sign: async () => undefined,
        send: async () => undefined,
      }),
      proposal_state: vi.fn(),
    });
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    mocks.useWallet.mockReturnValue({ address: "GOTHER", signTransaction: vi.fn(), isConnecting: false });
    view.rerender(<ProposalsPage />);
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
  });

  it("preserves description after confirmation failure", async () => {
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign: async () => undefined,
      send: async () => {
        throw new Error("Confirmation timed out waiting for inclusion");
      },
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Confirm failure draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      (await screen.findAllByText(/Confirmation timed out/i)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue(
      "Confirm failure draft",
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("treats discovery delay as indexing lag after confirmed success", async () => {
    mocks.refresh.mockResolvedValue(false);
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign: async () => undefined,
      send: async () => ({
        result: Uint8Array.from(Buffer.from(PROPOSAL_ID, "hex")),
        hash: "deadbeef",
      }),
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Indexed later");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(
      await screen.findByText(/Public history is still indexing/i, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Propose confirmed")).toBeInTheDocument();
    expect(screen.queryByText(/Propose failed/i)).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue("");
  });

  it("starts a short cooldown after a submit attempt and announces it", async () => {
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign: async () => {
        throw new Error("User rejected the request");
      },
      send: vi.fn(),
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Retry later");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(
      (await screen.findAllByText(/rejected the wallet request/i)).length,
    ).toBeGreaterThanOrEqual(1);

    const cooldownButton = await screen.findByRole("button", {
      name: "Wait to create…",
    });
    expect(cooldownButton).toBeDisabled();
    expect(cooldownButton).toHaveAttribute(
      "aria-describedby",
      "create-proposal-cooldown",
    );
    expect(screen.getByText(PROPOSE_COOLDOWN_ANNOUNCEMENT)).toBeInTheDocument();
    expect(screen.getByText(PROPOSE_COOLDOWN_ANNOUNCEMENT)).toHaveAttribute(
      "role",
      "status",
    );

    fireEvent.click(cooldownButton);
    expect(propose).toHaveBeenCalledTimes(1);
  });

  it("does not start cooldown when metadata validation fails", async () => {
    const propose = vi.fn();
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    ensureCreateOpen();
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(await screen.findByText("Title is required.")).toBeInTheDocument();
    expect(propose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Simulate proposal" }),
    ).toBeEnabled();
    expect(
      screen.queryByText(PROPOSE_COOLDOWN_ANNOUNCEMENT),
    ).not.toBeInTheDocument();
  });

  it("maps Governor threshold failures to voting power and delegation guidance", async () => {
    const propose = vi
      .fn()
      .mockRejectedValue(
        new Error("HostError: Error(Contract, #5002) InsufficientProposerVotes"),
      );
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Need more votes");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(
      (await screen.findAllByText(PROPOSE_ERROR_COPY.threshold)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("textbox", { name: "Title (required)" })).toHaveValue(
      "Need more votes",
    );
    expect(screen.queryByText(/HostError/i)).not.toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Wait to create…" }),
    ).toBeDisabled();
  });

  it("maps duplicate proposal rejections to plain language", async () => {
    const propose = vi
      .fn()
      .mockRejectedValue(
        new Error("HostError: Error(Contract, #5001) ProposalAlreadyExists"),
      );
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Same draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(
      (await screen.findAllByText(PROPOSE_ERROR_COPY.duplicate)).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("maps simulation authorization failures to wallet guidance", async () => {
    const propose = vi
      .fn()
      .mockRejectedValue(
        new Error("simulation failed: HostError: Error(Auth, InvalidAction)"),
      );
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription("Auth draft");
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));

    expect(
      (await screen.findAllByText(PROPOSE_ERROR_COPY.simulation_auth)).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("keeps a second click from opening another wallet prompt", async () => {
    const signGate = deferred<void>();
    const sign = vi.fn(() => signGate.promise);
    const propose = vi.fn().mockResolvedValue({
      simulation: { transactionData: {}, minResourceFee: "100000" },
      sign,
      send: async () => ({
        result: Uint8Array.from(Buffer.from(PROPOSAL_ID, "hex")),
        hash: "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
      }),
    });
    mocks.createGovernorClient.mockReturnValue({
      propose,
      proposal_state: vi.fn(),
    });

    render(<ProposalsPage />);
    fillDescription();
    fireEvent.click(screen.getByRole("button", { name: "Simulate proposal" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled(),
    );

    const confirm = screen.getByRole("button", { name: "Confirm" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    expect(
      await screen.findByText("Waiting for wallet approval…"),
    ).toBeInTheDocument();
    expect(sign).toHaveBeenCalledTimes(1);

    await act(async () => {
      signGate.resolve();
    });
    expect(await screen.findByText("Propose confirmed")).toBeInTheDocument();
  });
});
