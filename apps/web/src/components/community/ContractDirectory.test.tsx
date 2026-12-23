import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ContractDirectory } from "./ContractDirectory";

const contract = (ch: string) => "C" + ch.repeat(55);
const basic = { nftContract: contract("A"), governorContract: contract("B") };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("exposes all five roles and public network links to guests", () => {
  vi.stubEnv("NEXT_PUBLIC_STELLAR_NETWORK", "mainnet");
  vi.stubEnv("NEXT_PUBLIC_COMMUNITY_FACTORY_CONTRACT_ID", contract("F"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<dl><ContractDirectory record={{ ...basic, timelockContract: contract("D"), treasuryContract: contract("E") }} /></dl>);
  expect(screen.getAllByRole("link")).toHaveLength(5);
  expect(screen.getByTitle(contract("F"))).toBeVisible();
  expect(screen.getAllByRole("link")[0].getAttribute("href")).toContain("/public/contract/");
  fireEvent.click(screen.getByRole("button", { name: "Copy NFT contract" }));
  expect(writeText).toHaveBeenCalledWith(basic.nftContract);
});

it("only renders actions for deployed roles", () => {
  vi.stubEnv("NEXT_PUBLIC_COMMUNITY_FACTORY_CONTRACT_ID", "");
  render(<dl><ContractDirectory record={basic} /></dl>);
  expect(screen.getAllByText("Not deployed")).toHaveLength(3);
  expect(screen.getAllByRole("button")).toHaveLength(2);
});
