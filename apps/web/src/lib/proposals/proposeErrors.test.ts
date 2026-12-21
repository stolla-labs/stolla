import { describe, expect, it } from "vitest";
import { mapProposeError, PROPOSE_ERROR_COPY } from "@/lib/proposals/proposeErrors";

describe("mapProposeError", () => {
  it.each([
    [
      "threshold",
      new Error("HostError: Error(Contract, #5002) InsufficientProposerVotes"),
    ],
    ["threshold", new Error("simulation failed: insufficient voting power")],
    [
      "duplicate",
      new Error("HostError: Error(Contract, #5001) ProposalAlreadyExists"),
    ],
    ["duplicate", "proposal already exists"],
    [
      "simulation_auth",
      new Error("simulation failed: HostError: Error(Auth, InvalidAction)"),
    ],
    ["simulation_auth", new Error("transaction simulation failed: require_auth")],
    [
      "simulation_auth",
      new Error("simulation failed: Unauthorized function call for address"),
    ],
  ] as const)("maps %s failures to plain language", (kind, error) => {
    const mapped = mapProposeError(error);
    expect(mapped).not.toBeNull();
    expect(mapped?.kind).toBe(kind);
    expect(mapped?.message).toBe(PROPOSE_ERROR_COPY[kind]);
    expect(mapped?.message.toLowerCase()).not.toContain("hosterror");
    expect(mapped?.message).not.toMatch(/#50\d{2}/);
  });

  it("explains voting power and delegation on threshold failures", () => {
    const mapped = mapProposeError(
      new Error("Error(Contract, #5002) InsufficientProposerVotes"),
    );
    expect(mapped?.message).toMatch(/voting power/i);
    expect(mapped?.message).toMatch(/delegat/i);
    expect(mapped?.retryable).toBe(false);
  });

  it("leaves wallet rejection and unrelated simulation errors unmapped", () => {
    expect(mapProposeError(new Error("User rejected the request"))).toBeNull();
    expect(
      mapProposeError(new Error("simulation failed: insufficient balance")),
    ).toBeNull();
    expect(mapProposeError({ secret: "do-not-leak" })).toBeNull();
  });
});
