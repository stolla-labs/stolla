import { describe, expect, it } from "vitest";
import { PROPOSE_COOLDOWN_MS, mapProposeError } from "./proposeGuidance";

describe("proposeGuidance", () => {
  it("exposes a positive client-side cooldown duration", () => {
    expect(PROPOSE_COOLDOWN_MS).toBeGreaterThanOrEqual(3000);
  });

  it("explains voting power and delegation on threshold failures", () => {
    const mapped = mapProposeError(new Error("HostError: Error(Contract, #5001) BelowProposalThreshold"));
    expect(mapped.code).toBe("insufficient_threshold");
    expect(mapped.message.toLowerCase()).toContain("voting power");
    expect(mapped.message.toLowerCase()).toContain("delegat");
  });

  it("maps duplicate proposal errors", () => {
    const mapped = mapProposeError(new Error("Proposal already exists (duplicate)"));
    expect(mapped.code).toBe("duplicate_proposal");
    expect(mapped.message.toLowerCase()).toContain("already exists");
  });

  it("maps simulation auth failures", () => {
    const mapped = mapProposeError(new Error("Simulation failed: require_auth for proposer"));
    expect(mapped.code).toBe("simulation_auth");
    expect(mapped.message.toLowerCase()).toContain("authorization");
  });

  it("falls back to mapTransactionError for generic failures", () => {
    const mapped = mapProposeError(new Error("User rejected the request"));
    expect(mapped.code).toBe("transaction_error");
    expect(mapped.message.toLowerCase()).toContain("rejected");
  });
});
