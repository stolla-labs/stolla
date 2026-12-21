import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProposalState } from "@/lib/bindings/community-governor/src";

const mocks = vi.hoisted(() => ({
  useParams: vi.fn(),
  useWallet: vi.fn(),
  createGovernorClient: vi.fn(),
  createReadOnlyGovernorClient: vi.fn(),
  createReadOnlyNftClient: vi.fn(),
  fetchVoteTotals: vi.fn(),
  useProposalDiscovery: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useParams: mocks.useParams }));
vi.mock("@/context/WalletProvider", () => ({ useWallet: mocks.useWallet }));
vi.mock("@/lib/contracts", () => ({
  createGovernorClient: mocks.createGovernorClient,
  createReadOnlyGovernorClient: mocks.createReadOnlyGovernorClient,
  createReadOnlyNftClient: mocks.createReadOnlyNftClient,
}));
vi.mock("@/lib/proposal-events", () => ({
  fetchVoteTotals: mocks.fetchVoteTotals,
}));
vi.mock("@/hooks/useProposalDiscovery", () => ({
  useProposalDiscovery: mocks.useProposalDiscovery,
}));
vi.mock("@/lib/stellar", () => ({
  contractIds: { nft: "CNFT", governor: "CGOV" },
  config: {
    networkPassphrase: "Test SDF Network ; September 2015",
    rpcUrl: "https://rpc",
    horizonUrl: "https://horizon",
    friendbotUrl: null,
  },
  stellarConfig: { testnet: {}, mainnet: {} },
}));

import ProposalDetailPage from "@/app/(app)/proposals/[id]/page";
import { atlasCommunity } from "@/test/fixtures/communities";

const VALID_ID = "ab".repeat(32);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function mockWallet() {
  mocks.useWallet.mockReturnValue({
    address: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    signTransaction: vi.fn(),
    isConnecting: false,
  });
}

function mockVoteTotals() {
  mocks.fetchVoteTotals.mockResolvedValue({
    totals: {
      for: BigInt(0),
      against: BigInt(0),
      abstain: BigInt(0),
      total: BigInt(0),
    },
    incomplete: false,
  });
}

function mockReadOnly(overrides: Record<string, unknown> = {}) {
  mocks.createReadOnlyGovernorClient.mockReturnValue({
    proposal_state: vi.fn().mockResolvedValue({ result: ProposalState.Active }),
    proposal_snapshot: vi.fn().mockResolvedValue({ result: 1_500_000 }),
    proposal_proposer: vi.fn().mockResolvedValue({ result: "GPROPOSER" }),
    proposal_deadline: vi.fn().mockResolvedValue({ result: 2_000_000 }),
    quorum: vi.fn().mockResolvedValue({ result: BigInt(100) }),
    has_voted: vi.fn().mockResolvedValue({ result: false }),
    ...overrides,
  });
}

function mockGovernor(overrides: Record<string, unknown> = {}) {
  mocks.createGovernorClient.mockReturnValue({
    proposal_state: vi.fn().mockResolvedValue({ result: ProposalState.Active }),
    has_voted: vi.fn().mockResolvedValue({ result: false }),
    proposal_snapshot: vi.fn().mockResolvedValue({ result: 1_500_000 }),
    quorum: vi.fn().mockResolvedValue({ result: BigInt(100) }),
    cast_vote: vi.fn().mockResolvedValue({
      signAndSend: vi.fn().mockResolvedValue({ getTransactionResponse: { status: "SUCCESS" } }),
    }),
    ...overrides,
  });
}

function mockNft(overrides: Record<string, unknown> = {}) {
  mocks.createReadOnlyNftClient.mockReturnValue({
    get_votes: vi.fn().mockResolvedValue({ result: BigInt(3) }),
    ...overrides,
  });
}

function mockConnectedWallet(address = "GWALLET") {
  mocks.useWallet.mockReturnValue({
    address,
    connect: vi.fn(),
    disconnect: vi.fn(),
    signTransaction: vi.fn(),
    isConnecting: false,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockWallet();
  mockVoteTotals();
  mockReadOnly();
  mockGovernor();
  mockNft();
  mocks.useProposalDiscovery.mockReturnValue({
    proposals: [],
    loading: false,
    error: null,
    empty: true,
    refresh: vi.fn(),
  });
});


describe("ProposalDetailPage", () => {
  it("rejects non-hexadecimal IDs before any RPC request", async () => {
    mocks.useParams.mockReturnValue({ id: "not-hex-at-all" });
    render(<ProposalDetailPage />);

    expect(
      await screen.findByRole("heading", { name: "Invalid proposal ID" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to proposals" })).toHaveAttribute(
      "href",
      "/proposals",
    );
    expect(mocks.createGovernorClient).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Cast vote" })).not.toBeInTheDocument();
  });

  it("rejects truncated hex IDs", async () => {
    mocks.useParams.mockReturnValue({ id: "ab".repeat(16) });
    render(<ProposalDetailPage />);
    expect(
      await screen.findByRole("heading", { name: "Invalid proposal ID" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to proposals" })).toHaveAttribute(
      "href",
      "/proposals",
    );
  });

  it("rejects oversized hex IDs", async () => {
    mocks.useParams.mockReturnValue({ id: "ab".repeat(33) });
    render(<ProposalDetailPage />);
    expect(
      await screen.findByRole("heading", { name: "Invalid proposal ID" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to proposals" })).toHaveAttribute(
      "href",
      "/proposals",
    );
  });

  it("renders an unavailable state for well-formed unknown IDs", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockReadOnly({
      proposal_state: vi.fn().mockRejectedValue(new Error("Contract error")),
    });

    render(<ProposalDetailPage />);

    expect(
      await screen.findByRole("heading", { name: "Proposal unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to proposals" })).toHaveAttribute(
      "href",
      "/proposals",
    );
    expect(screen.queryByRole("heading", { name: "Cast vote" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Contract error/)).not.toBeInTheDocument();
  });

  it("renders vote controls for a valid known proposal", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });

    render(<ProposalDetailPage />);

    expect(
      await screen.findByRole("heading", { name: "Cast vote" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Active")).toBeInTheDocument(),
    );
  });

  it("shows snapshot and deadline ledger numbers for a valid proposal", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    const snapshot = vi.fn().mockResolvedValue({ result: 1_500_000 });
    const deadline = vi.fn().mockResolvedValue({ result: 2_000_000 });
    mockReadOnly({
      proposal_snapshot: snapshot,
      proposal_deadline: deadline,
    });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("1500000")).toBeInTheDocument();
    expect(screen.getByText("2000000")).toBeInTheDocument();
    expect(screen.getByText(/Approx\. voting window: ~28d 22h/)).toHaveTextContent(
      "Estimate assumes ~5s per ledger; the deadline ledger is authoritative.",
    );
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(deadline).toHaveBeenCalledTimes(1);
    const snapshotArg = snapshot.mock.calls[0][0];
    const deadlineArg = deadline.mock.calls[0][0];
    // Vitest/jsdom can expose Buffer instances that fail Buffer.isBuffer across realms.
    expect(snapshotArg.proposal_id).toBeInstanceOf(Uint8Array);
    expect(deadlineArg.proposal_id).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(snapshotArg.proposal_id).toString("hex")).toBe(VALID_ID);
    expect(Buffer.from(deadlineArg.proposal_id).toString("hex")).toBe(VALID_ID);
  });

  it("shows approximate time remaining when the latest ledger is known", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mocks.useProposalDiscovery.mockReturnValue({
      proposals: [],
      latestLedger: 1_990_000,
    });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("2000000")).toBeInTheDocument();
    expect(screen.getByText(/Approx\. ~13h 53m remaining at last scan/)).toBeInTheDocument();
  });

  it("keeps proposal state visible when deadline read fails", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockReadOnly({
      proposal_deadline: vi.fn().mockRejectedValue(new Error("deadline boom")),
    });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText("1500000")).toBeInTheDocument();
    expect(screen.queryByText(/Approx\. voting window/)).not.toBeInTheDocument();
  });

  it("does not estimate a missing deadline ledger", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockReadOnly({ proposal_deadline: vi.fn().mockResolvedValue({ result: null }) });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/Approx\./)).not.toBeInTheDocument();
  });

  it("ignores a stale response after navigating to another proposal", async () => {
    const firstId = "ab".repeat(32);
    const secondId = "cd".repeat(32);
    let currentId = firstId;
    const firstResponse = deferred<{ result: ProposalState }>();
    const secondResponse = deferred<{ result: ProposalState }>();
    const proposalState = vi
      .fn()
      .mockReturnValueOnce(firstResponse.promise)
      .mockReturnValueOnce(secondResponse.promise);

    mocks.useParams.mockImplementation(() => ({ id: currentId }));
    mockReadOnly({
      proposal_state: proposalState,
    });

    const { rerender } = render(<ProposalDetailPage />);
    currentId = secondId;
    rerender(<ProposalDetailPage />);

    await act(async () => {
      secondResponse.resolve({ result: ProposalState.Active });
    });
    expect(await screen.findByText("Active")).toBeInTheDocument();

    await act(async () => {
      firstResponse.resolve({ result: ProposalState.Pending });
    });
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.queryByText("Loading proposal…")).not.toBeInTheDocument();
  });

  it("asks disconnected users to connect instead of showing zero voting power", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    render(<ProposalDetailPage />);

    expect(
      await screen.findByText("Connect your wallet to view voting power."),
    ).toBeInTheDocument();
    expect(mocks.createReadOnlyNftClient).not.toHaveBeenCalled();
    expect(screen.queryByText("Delegate your membership NFT")).not.toBeInTheDocument();
  });

  it("shows a loading state while voting power is fetched", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    const pending = deferred<{ result: bigint }>();
    mockNft({ get_votes: vi.fn().mockReturnValue(pending.promise) });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("Active")).toBeInTheDocument();
    const votingPowerLabel = screen.getByText("Your voting power");
    const votingPowerValue = votingPowerLabel.parentElement;
    expect(votingPowerValue?.textContent).not.toMatch(/\b0\b/);
    expect(votingPowerValue?.textContent).not.toContain(
      "Connect your wallet to view voting power.",
    );
    expect(votingPowerValue?.querySelector("[aria-hidden='true']")).toBeTruthy();

    await act(async () => {
      pending.resolve({ result: BigInt(7) });
    });
    expect(await screen.findByText("7")).toBeInTheDocument();
  });

  it("shows exact positive voting power without precision loss", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    const power = BigInt("9007199254740993");
    mockNft({
      get_votes: vi.fn().mockResolvedValue({ result: power }),
    });

    render(<ProposalDetailPage />);

    expect(await screen.findByText(power.toString())).toBeInTheDocument();
  });

  it("guides users when voting power is zero", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mockNft({
      get_votes: vi.fn().mockResolvedValue({ result: BigInt(0) }),
    });

    render(<ProposalDetailPage />);

    expect(
      await screen.findByText(/Delegate your membership NFT on the Community page/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your voting power").parentElement?.querySelector(".font-mono")
        ?.textContent,
    ).toBe("0");
  });

  it("keeps proposal details visible when voting power read fails", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mockNft({
      get_votes: vi.fn().mockRejectedValue(new Error("votes boom")),
    });

    render(<ProposalDetailPage />);

    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Cast vote" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(screen.queryByText("votes boom")).not.toBeInTheDocument();
  });

  it("refreshes voting power when the connected address changes", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet("GWALLET1");
    const getVotes = vi
      .fn()
      .mockResolvedValueOnce({ result: BigInt(1) })
      .mockResolvedValueOnce({ result: BigInt(4) });
    mockNft({ get_votes: getVotes });

    const { rerender } = render(<ProposalDetailPage />);
    expect(await screen.findByText("1")).toBeInTheDocument();

    mockConnectedWallet("GWALLET2");
    rerender(<ProposalDetailPage />);

    expect(await screen.findByText("4")).toBeInTheDocument();
    expect(getVotes).toHaveBeenCalledTimes(2);
    expect(getVotes.mock.calls[0][0]).toEqual({ account: "GWALLET1" });
    expect(getVotes.mock.calls[1][0]).toEqual({ account: "GWALLET2" });
  });

  it("requests has_voted only when a wallet is connected", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    const hasVoted = vi.fn().mockResolvedValue({ result: false });
    mockGovernor({ has_voted: hasVoted });

    render(<ProposalDetailPage />);
    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(hasVoted).not.toHaveBeenCalled();

    mockConnectedWallet("GWALLET");
    mockGovernor({ has_voted: hasVoted });
    const { unmount } = render(<ProposalDetailPage />);
    unmount();
    render(<ProposalDetailPage />);
    await waitFor(() => expect(hasVoted).toHaveBeenCalled());
    expect(hasVoted.mock.calls[0][0].account).toBe("GWALLET");
  });

  it.each([
    ["For", 1],
    ["Against", 0],
    ["Abstain", 2],
  ] as const)(
    "maps %s votes to vote_type %i with reason and voter",
    async (label, voteType) => {
      mocks.useParams.mockReturnValue({ id: VALID_ID });
      mockConnectedWallet("GVOTER");
      const castVote = vi.fn().mockResolvedValue({
        signAndSend: vi.fn().mockResolvedValue({ getTransactionResponse: { status: "SUCCESS" } }),
      });
      mockGovernor({ cast_vote: castVote });

      render(<ProposalDetailPage />);
      expect(await screen.findByRole("heading", { name: "Cast vote" })).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Vote reason/i), {
        target: { value: "My reason" },
      });
      fireEvent.click(screen.getByRole("button", { name: label }));

      await waitFor(() => expect(castVote).toHaveBeenCalledTimes(1));
      const args = castVote.mock.calls[0][0];
      expect(args.vote_type).toBe(voteType);
      expect(args.reason).toBe("My reason");
      expect(args.voter).toBe("GVOTER");
      expect(Buffer.from(args.proposal_id).toString("hex")).toBe(VALID_ID);
      expect(await screen.findByText("Vote confirmed!")).toBeInTheDocument();
    },
  );

  it("refreshes proposal state after a confirmed vote", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    const proposalState = vi
      .fn()
      .mockResolvedValueOnce({ result: ProposalState.Active })
      .mockResolvedValueOnce({ result: ProposalState.Succeeded });
    const hasVoted = vi
      .fn()
      .mockResolvedValueOnce({ result: false })
      .mockResolvedValueOnce({ result: true });
    mockReadOnly({
      proposal_state: proposalState,
    });
    mockGovernor({
      has_voted: hasVoted,
      cast_vote: vi.fn().mockResolvedValue({
        signAndSend: vi.fn().mockResolvedValue({ getTransactionResponse: { status: "SUCCESS" } }),
      }),
    });

    render(<ProposalDetailPage />);
    expect(await screen.findByText("Active")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "For" }));
    expect(await screen.findByText("Vote confirmed!")).toBeInTheDocument();
    await waitFor(() => expect(proposalState.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(hasVoted.mock.calls.length).toBeGreaterThan(1));
  });

  it("does not report success after wallet rejection", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mockGovernor({
      cast_vote: vi.fn().mockResolvedValue({
        signAndSend: vi.fn().mockRejectedValue(new Error("User rejected the request")),
      }),
    });

    render(<ProposalDetailPage />);
    expect(await screen.findByRole("heading", { name: "Cast vote" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "For" }));

    expect(
      (await screen.findAllByText(/rejected the wallet request/i)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Vote confirmed!")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
  });

  it("does not report success after a duplicate vote", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mockGovernor({
      cast_vote: vi.fn().mockResolvedValue({
        signAndSend: vi
          .fn()
          .mockRejectedValue(new Error("HostError: Error(Contract, #5016)")),
      }),
    });

    render(<ProposalDetailPage />);
    expect(await screen.findByRole("heading", { name: "Cast vote" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Against" }));

    expect(
      (await screen.findAllByText("You have already voted on this proposal."))
        .length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Vote confirmed!")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
  });

  it("copies the canonical community-scoped proposal URL", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    mocks.useParams.mockReturnValue({
      id: atlasCommunity.record.id,
      proposalId: VALID_ID,
    });

    render(
      <ProposalDetailPage proposalId={VALID_ID} community={atlasCommunity} />,
    );
    expect(await screen.findByText("Active")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Share proposal page link" }),
    );
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/communities/${atlasCommunity.record.id}/proposals/${VALID_ID}`,
    );
    expect(
      await screen.findByText("Proposal link copied."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Share proposal page link" }),
    ).toBeInTheDocument();
  });

  it("uses native share when available for the proposal URL", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share,
    });
    mocks.useParams.mockReturnValue({
      id: atlasCommunity.record.id,
      proposalId: VALID_ID,
    });

    render(
      <ProposalDetailPage proposalId={VALID_ID} community={atlasCommunity} />,
    );
    expect(await screen.findByText("Active")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Share proposal page link" }),
    );
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].url).toBe(
      `${window.location.origin}/communities/${atlasCommunity.record.id}/proposals/${VALID_ID}`,
    );
    expect(
      await screen.findByText("Proposal page shared."),
    ).toBeInTheDocument();
  });

  it("hides share control without community context", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    render(<ProposalDetailPage />);
    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share proposal page link" }),
    ).not.toBeInTheDocument();
  });

  it("displays voting-power composition breakdown when balance and delegation are loaded", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet("GWALLET_USER");
    mockNft({
      get_votes: vi.fn().mockResolvedValue({ result: BigInt(5) }),
      balance: vi.fn().mockResolvedValue({ result: 2 }),
      get_delegate: vi.fn().mockResolvedValue({ result: "GWALLET_USER" }),
    });

    render(<ProposalDetailPage />);

    expect(
      await screen.findByRole("group", { name: "Voting power breakdown" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Own tokens (self-delegated)")).toBeInTheDocument();
    expect(
      screen.getByText("Received from others (delegated-in)"),
    ).toBeInTheDocument();
  });

  it("updates quorum progress when confirmed voting refreshes totals", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mocks.fetchVoteTotals.mockResolvedValueOnce({
      totals: { for: BigInt(10), against: BigInt(100), abstain: BigInt(15), total: BigInt(125) }, incomplete: false,
    }).mockResolvedValue({
      totals: { for: BigInt(85), against: BigInt(100), abstain: BigInt(15), total: BigInt(200) }, incomplete: false,
    });
    render(<ProposalDetailPage />);
    await screen.findByRole("heading", { name: "Cast vote" });
    expect(screen.getByRole("progressbar", { name: "Quorum progress" })).toHaveAttribute("aria-valuenow", "25");
    fireEvent.click(screen.getByRole("button", { name: "For" }));
    await waitFor(() => expect(screen.getByRole("progressbar", { name: "Quorum progress" })).toHaveAttribute("aria-valuenow", "100"));
  });

  it("does not invent zero quorum progress after a totals provider failure", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mocks.fetchVoteTotals.mockRejectedValue(new Error("RPC unavailable"));
    render(<ProposalDetailPage />);
    await screen.findByRole("heading", { name: "Cast vote" });
    expect(screen.getByText("Quorum progress unavailable.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows a scoped receipt only after the vote confirms and hides it on navigation", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    const pending = deferred<unknown>();
    mockGovernor({ cast_vote: vi.fn().mockResolvedValue({ signAndSend: () => pending.promise }) });
    const { rerender } = render(<ProposalDetailPage community={atlasCommunity} />);
    await screen.findByRole("heading", { name: "Cast vote" });
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "For" }));
    await screen.findByText("Waiting for wallet approval…");
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
    await act(async () => pending.resolve({
      getTransactionResponse: { status: "SUCCESS" },
      sendTransactionResponse: { hash: "cd".repeat(32) },
    }));
    const receipt = await screen.findByRole("region", { name: "Vote receipt" });
    expect(receipt).toHaveTextContent(atlasCommunity.metadata!.name!);
    expect(screen.getByRole("link", { name: "Open in explorer" })).toHaveAttribute(
      "href", `https://stellar.expert/explorer/testnet/tx/${"cd".repeat(32)}`,
    );
    mocks.useParams.mockReturnValue({ id: "ef".repeat(32) });
    rerender(<ProposalDetailPage community={atlasCommunity} />);
    await screen.findByRole("heading", { name: "Cast vote" });
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
  });

  it("keeps a confirmed receipt when refreshing proposal data fails", async () => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    const proposalState = vi.fn().mockResolvedValueOnce({ result: ProposalState.Active })
      .mockRejectedValue(new Error("RPC unavailable"));
    mockReadOnly({ proposal_state: proposalState });
    render(<ProposalDetailPage />);
    await screen.findByRole("heading", { name: "Cast vote" });
    fireEvent.click(screen.getByRole("button", { name: "For" }));
    expect(await screen.findByRole("region", { name: "Vote receipt" })).toHaveTextContent("Transaction hash unavailable");
    expect(await screen.findByText(/Your vote was confirmed, but proposal data/)).toBeInTheDocument();
  });

  it.each(["FAILED", "NOT_FOUND", undefined])("does not issue a receipt for an unconfirmed SDK result (%s)", async (status) => {
    mocks.useParams.mockReturnValue({ id: VALID_ID });
    mockConnectedWallet();
    mockGovernor({ cast_vote: vi.fn().mockResolvedValue({
      signAndSend: vi.fn().mockResolvedValue({ getTransactionResponse: { status } }),
    }) });
    render(<ProposalDetailPage />);
    await screen.findByRole("heading", { name: "Cast vote" });
    fireEvent.click(screen.getByRole("button", { name: "For" }));
    await screen.findByText("Submission failed");
    expect(screen.queryByRole("region", { name: "Vote receipt" })).not.toBeInTheDocument();
  });

});

describe("ProposalDetailPage live totals", () => {
  const INTERVAL = 15_000;
  const totalsOf = (forVotes: number) => ({
    totals: {
      for: BigInt(forVotes),
      against: BigInt(0),
      abstain: BigInt(0),
      total: BigInt(forVotes),
    },
    incomplete: false,
  });
  const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const forValue = () =>
    screen.getByText("For", { selector: "dt" }).nextElementSibling?.textContent;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    mocks.useParams.mockReturnValue({ id: VALID_ID });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function renderLoaded() {
    render(<ProposalDetailPage />);
    await advance(0);
    expect(screen.getByText("Active")).toBeInTheDocument();
  }

  it("refreshes totals after a confirmed vote and shows when they were updated", async () => {
    mockConnectedWallet();
    mocks.fetchVoteTotals
      .mockResolvedValueOnce(totalsOf(1))
      .mockResolvedValue(totalsOf(5));
    await renderLoaded();
    expect(forValue()).toBe("1");
    expect(screen.getByText(/Last updated/)).toBeInTheDocument();
    expect(document.querySelector("time")).toHaveAttribute("datetime");

    fireEvent.click(screen.getByRole("button", { name: "For" }));
    await advance(0);
    await advance(0);

    expect(screen.getByText("Vote confirmed!")).toBeInTheDocument();
    expect(forValue()).toBe("5");
    expect(mocks.fetchVoteTotals).toHaveBeenCalledTimes(2);
  });

  it("polls while visible and pauses while the tab is hidden", async () => {
    mocks.fetchVoteTotals
      .mockResolvedValueOnce(totalsOf(1))
      .mockResolvedValueOnce(totalsOf(2))
      .mockResolvedValue(totalsOf(3));
    await renderLoaded();

    await advance(INTERVAL);
    expect(mocks.fetchVoteTotals).toHaveBeenCalledTimes(2);
    expect(forValue()).toBe("2");

    act(() => setHidden(true));
    await advance(INTERVAL * 10);
    expect(mocks.fetchVoteTotals).toHaveBeenCalledTimes(2);

    await act(async () => setHidden(false));
    expect(mocks.fetchVoteTotals).toHaveBeenCalledTimes(3);
    expect(forValue()).toBe("3");
  });

  it("does not poll proposals that are not Active", async () => {
    mockReadOnly({
      proposal_state: vi.fn().mockResolvedValue({ result: ProposalState.Succeeded }),
    });
    render(<ProposalDetailPage />);
    await advance(0);
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    await advance(INTERVAL * 5);
    expect(mocks.fetchVoteTotals).toHaveBeenCalledTimes(1);
  });

  it("keeps the last good totals and offers a retry when a refresh fails", async () => {
    mocks.fetchVoteTotals
      .mockResolvedValueOnce(totalsOf(4))
      .mockRejectedValueOnce(new Error("rpc down"))
      .mockResolvedValue(totalsOf(6));
    await renderLoaded();

    await advance(INTERVAL);
    expect(forValue()).toBe("4");
    expect(screen.getByText(/Could not refresh vote totals/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await advance(0);
    expect(forValue()).toBe("6");
    expect(screen.queryByText(/Could not refresh vote totals/)).not.toBeInTheDocument();
  });
});
