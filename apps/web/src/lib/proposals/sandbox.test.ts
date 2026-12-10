import { Buffer } from "buffer";
import { describe, expect, it, vi } from "vitest";
import { Address, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { describeDecodedSandboxEffects, runProposalSandbox } from "./sandbox";

const PROPOSER = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
const TREASURY = StrKey.encodeContract(Buffer.alloc(32, 2));
const ASSET = StrKey.encodeContract(Buffer.alloc(32, 3));
const RECIPIENT = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));

describe("proposal simulation sandbox (#523)", () => {
  it("runs read-only simulation without signing, decodes effects, and formats XLM fee", async () => {
    const simulateFn = vi.fn().mockResolvedValue({ resourceFee: 250_000 });
    const res = await runProposalSandbox({
      proposer: PROPOSER,
      treasuryContractId: TREASURY,
      targets: [TREASURY],
      functions: ["pay"],
      args: [
        [
          Address.fromString(ASSET).toScVal(),
          Address.fromString(RECIPIENT).toScVal(),
          nativeToScVal(BigInt(5_000_000), { type: "i128" }),
          xdr.ScVal.scvBytes(Buffer.from("ops", "utf8")),
        ],
      ],
      description: "Pay contributor",
      simulateFn,
    });

    expect(simulateFn).toHaveBeenCalledTimes(1);
    expect(res.severity).toBe("ok");
    expect(res.canProceed).toBe(true);
    expect(res.effects[0].summary).toContain("Treasury transfer:");
    expect(res.feeEstimate).toEqual({ stroops: "250000", xlm: "0.025" });
    expect(res.preSubmit.ok).toBe(true);
  });

  it("blocks submission and surfaces catalog language on simulation or malformed failure", async () => {
    const badCalldata = describeDecodedSandboxEffects(
      { targets: [TREASURY], functions: ["pay", "extra"], args: [[]] },
      { treasuryContractId: TREASURY },
    );
    expect(badCalldata.severity).toBe("blocking");

    const failed = await runProposalSandbox({
      proposer: PROPOSER,
      targets: [PROPOSER],
      functions: ["noop"],
      args: [[]],
      description: "Test",
      simulateFn: async () => {
        throw new Error("HostError: transaction simulation failed");
      },
    });

    expect(failed.severity).toBe("blocking");
    expect(failed.canProceed).toBe(false);
    expect(failed.errorMessage).toMatch(/could not be simulated/i);
    expect(failed.preSubmit.ok).toBe(false);
  });

  it("marks unrecognized contract actions as warning severity while permitting proceed", () => {
    const unknown = describeDecodedSandboxEffects({
      targets: [TREASURY],
      functions: ["custom_fn"],
      args: [[]],
    });
    expect(unknown.severity).toBe("warning");
    expect(unknown.effects[0].summary).toContain("Custom contract call custom_fn");
  });
});
