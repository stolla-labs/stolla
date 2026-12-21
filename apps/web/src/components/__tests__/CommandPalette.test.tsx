import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityRegistryProvider } from "@/lib/community/CommunityRegistryProvider";
import type { Community, CommunityRegistry } from "@/lib/community/types";
import { CommandPalette } from "../CommandPalette";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  list: vi.fn(),
  watchlist: vi.fn(),
  storedIds: vi.fn(),
  loadIndex: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/hooks/useCommunityWatchlist", () => ({ useCommunityWatchlist: mocks.watchlist }));
vi.mock("@/lib/contracts", () => ({ getStoredProposalIdsFor: mocks.storedIds }));
vi.mock("@/lib/proposal-index/load", () => ({ loadProposalIndex: mocks.loadIndex }));

const COMMUNITY_ID = "ab".repeat(32);
const OTHER_ID = "cd".repeat(32);
const PROPOSAL_ID = "ef".repeat(32);
const GOVERNOR = "governor-public";
const community = (id: string, name: string, governorContract = GOVERNOR) => ({
  record: { id, governorContract },
  metadata: { name },
}) as Community;
const registry = { list: mocks.list, get: vi.fn() } satisfies CommunityRegistry;

function renderPalette() {
  return render(
    <CommunityRegistryProvider registry={registry}>
      <CommandPalette />
    </CommunityRegistryProvider>,
  );
}

describe("CommandPalette", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.watchlist.mockReturnValue({ entries: [], connected: false });
    mocks.storedIds.mockReturnValue([]);
    mocks.list.mockResolvedValue({
      communities: [community(COMMUNITY_ID, "Builders Guild"), community(OTHER_ID, "Artists Circle", "governor-artists")],
      nextCursor: null,
      malformedRecords: 0,
    });
    mocks.loadIndex.mockResolvedValue({ status: "empty", snapshot: { records: [] } });
  });

  it("opens from the button and shortcut, filters, and selects with the keyboard", async () => {
    renderPalette();
    fireEvent.click(screen.getByRole("button", { name: /Search/i }));
    const input = screen.getByRole("combobox");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("aria-controls");
    await screen.findByRole("option", { name: /Builders Guild/ });

    fireEvent.change(input, { target: { value: "artists" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Artists Circle/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith(`/communities/${OTHER_ID}`);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByRole("combobox")).toHaveFocus();
    await screen.findByRole("option", { name: /Artists Circle/ });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: /Artists Circle/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Search/i })).toHaveFocus();
  });

  it("routes recent public proposals and excludes unknown cached entities for guests", async () => {
    mocks.storedIds.mockImplementation((governor: string) => governor === GOVERNOR
      ? [PROPOSAL_ID, "javascript:bad"]
      : []);
    mocks.loadIndex.mockResolvedValue({
      status: "ok",
      snapshot: { records: [
        { governorContractId: GOVERNOR, proposalId: PROPOSAL_ID, events: [{ name: "ProposalCreated", ledger: 12, description: "Fund public tooling" }] },
        { governorContractId: "private-governor", proposalId: "12".repeat(32), events: [] },
      ] },
    });
    renderPalette();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    const input = screen.getByRole("combobox");
    const option = await screen.findByRole("option", { name: /Fund public tooling/ });
    expect(screen.queryByText(/private-governor/)).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "public tooling" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.click(option);
    expect(mocks.push).toHaveBeenCalledWith(`/communities/${COMMUNITY_ID}/proposals/${PROPOSAL_ID}`);
  });

  it("prioritizes watched communities without duplicating registry results", async () => {
    mocks.watchlist.mockReturnValue({
      connected: true,
      entries: [{ communityId: OTHER_ID, name: "Artists Circle", pinnedAt: "2026-01-01" }],
    });
    renderPalette();
    fireEvent.click(screen.getByRole("button", { name: /Search/i }));
    await screen.findByRole("option", { name: /Artists Circle/ });
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("Artists Circle");
    expect(options[0]).toHaveTextContent("Watched community");
  });

  it("shows loading and empty states", async () => {
    let finish!: (value: unknown) => void;
    mocks.list.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderPalette();
    fireEvent.click(screen.getByRole("button", { name: /Search/i }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading communities and proposals");
    finish({ communities: [], nextCursor: null, malformedRecords: 0 });
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(within(screen.getByRole("dialog")).getByText("No results found.")).toBeInTheDocument();
  });
});
