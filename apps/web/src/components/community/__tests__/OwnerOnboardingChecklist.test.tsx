/** Covers issue #400: owner-only checklist visibility, dismissal, and restore. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OwnerOnboardingChecklist } from "../OwnerOnboardingChecklist";
import { OwnerOnboardingRestore } from "../OwnerOnboardingRestore";
import {
  dismissOwnerOnboarding,
  readOwnerOnboardingState,
} from "@/lib/community/ownerOnboarding";

const mocks = vi.hoisted(() => ({
  wallet: { address: null as string | null },
}));

vi.mock("@/context/WalletProvider", () => ({
  useWallet: () => mocks.wallet,
  useOptionalWallet: () => mocks.wallet,
}));

vi.mock("@/lib/community/ownerOnboardingDetect", () => ({
  detectOwnerOnboardingProgress: vi.fn(async () => ({
    mintMembers: true,
    shareLink: false,
    firstProposal: false,
    verifyDelegation: false,
  })),
}));

const COMMUNITY_ID = "ab".repeat(32);
const OWNER = "GO".padEnd(56, "O");
const MEMBER = "GM".padEnd(56, "M");

function renderChecklist() {
  return render(
    <OwnerOnboardingChecklist
      communityId={COMMUNITY_ID}
      communityOwner={OWNER}
      nftContract={"CA".padEnd(56, "A")}
      governorContract={"CB".padEnd(56, "B")}
    />,
  );
}

describe("OwnerOnboardingChecklist", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.wallet.address = null;
  });

  it("never shows the owner checklist to a non-owner wallet", () => {
    mocks.wallet.address = MEMBER;
    renderChecklist();
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
  });

  it("never shows the owner checklist when no wallet is connected", () => {
    renderChecklist();
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
  });

  it("shows deep links for the owner and auto-checks detectable steps", async () => {
    mocks.wallet.address = OWNER;
    renderChecklist();

    expect(
      await screen.findByRole("heading", { name: "Owner onboarding checklist" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open mint form" })).toHaveAttribute(
      "href",
      `/community?community=${COMMUNITY_ID}#mint-members`,
    );
    expect(screen.getByRole("link", { name: "Jump to invite link" })).toHaveAttribute(
      "href",
      "#share-invite-link",
    );
    expect(screen.getByRole("link", { name: "Open proposals" })).toHaveAttribute(
      "href",
      `/communities/${COMMUNITY_ID}/proposals#create-proposal`,
    );
    expect(screen.getByRole("link", { name: "Check delegation" })).toHaveAttribute(
      "href",
      `/community?community=${COMMUNITY_ID}#verify-delegation`,
    );
    expect(await screen.findByText(/Completed:/)).toBeInTheDocument();
  });

  it("persists dismissal for the same community and wallet", async () => {
    const user = userEvent.setup();
    mocks.wallet.address = OWNER;
    const view = renderChecklist();

    await screen.findByRole("heading", { name: "Owner onboarding checklist" });
    await user.click(screen.getByRole("button", { name: "Dismiss owner onboarding checklist" }));

    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
    expect(readOwnerOnboardingState(COMMUNITY_ID, OWNER).dismissed).toBe(true);

    view.unmount();
    renderChecklist();
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the checklist visible for a different owner wallet after another wallet dismisses it", async () => {
    dismissOwnerOnboarding(COMMUNITY_ID, OWNER);
    mocks.wallet.address = OWNER;
    const { rerender } = renderChecklist();
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();

    mocks.wallet.address = MEMBER;
    rerender(
      <OwnerOnboardingChecklist
        communityId={COMMUNITY_ID}
        communityOwner={MEMBER}
        nftContract={"CA".padEnd(56, "A")}
        governorContract={"CB".padEnd(56, "B")}
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Owner onboarding checklist" }),
    ).toBeInTheDocument();
  });
});

describe("OwnerOnboardingRestore", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.wallet.address = OWNER;
  });

  it("hides restore controls from non-owners", () => {
    mocks.wallet.address = MEMBER;
    render(
      <OwnerOnboardingRestore communityId={COMMUNITY_ID} communityOwner={OWNER} />,
    );
    expect(
      screen.queryByRole("heading", { name: "Owner onboarding checklist" }),
    ).not.toBeInTheDocument();
  });

  it("restores a dismissed checklist from settings", async () => {
    const user = userEvent.setup();
    dismissOwnerOnboarding(COMMUNITY_ID, OWNER);
    render(
      <OwnerOnboardingRestore communityId={COMMUNITY_ID} communityOwner={OWNER} />,
    );

    await user.click(await screen.findByRole("button", { name: "Show onboarding checklist" }));
    expect(readOwnerOnboardingState(COMMUNITY_ID, OWNER).dismissed).toBe(false);
    expect(
      screen.getByText("Checklist restored. Open the community page to continue."),
    ).toBeInTheDocument();
  });
});
