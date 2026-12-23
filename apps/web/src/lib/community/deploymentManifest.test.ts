import { expect, it } from "vitest";
import { atlasCommunity } from "@/test/fixtures/communities";
import { deploymentManifest } from "./deploymentManifest";

it("exports a stable public record even when the source gains private fields", () => {
  const privateFields = { jwt: "private", inviteSignature: "private", secretKey: "private" };
  const source = {
    ...atlasCommunity, ...privateFields,
    record: { ...atlasCommunity.record, ...privateFields, timelockContract: "lock", treasuryContract: "vault" },
    governance: { ...atlasCommunity.governance, ...privateFields },
  };
  const data = deploymentManifest(source, "testnet", "factory");
  expect(JSON.stringify(data)).not.toContain("private");
  expect(data).toMatchSnapshot();
});

it("omits credentials in metadata URLs and preserves absent deployments", () => {
  const source = { ...atlasCommunity, record: {
    ...atlasCommunity.record, metadataUri: "https://example.org/file?token=private",
  }};
  const data = deploymentManifest(source, "mainnet");
  expect(data.metadata.uri).toBeNull();
  expect(data.contracts.factory).toBeNull();
  expect(data.network).toBe("mainnet");
});
