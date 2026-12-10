import { describe, expect, it } from "vitest";
import { fetchTreasuryBalances, formatTokenAmount } from "./overview";

describe("treasury overview helpers (#504)", () => {
  it("formats 7-decimal Stellar asset balances cleanly", () => {
    expect(formatTokenAmount(BigInt(0))).toBe("0");
    expect(formatTokenAmount(BigInt(12_500_0000000))).toBe("12,500");
    expect(formatTokenAmount(BigInt(15_250_000))).toBe("1.525");
    expect(formatTokenAmount(BigInt(10_000_001))).toBe("1.0000001");
  });

  it("loads balances and isolates single-asset errors gracefully", async () => {
    const assets = [
      { symbol: "USDC", contractId: "CUSDC", decimals: 7 },
      { symbol: "XLM", contractId: "CXLM", decimals: 7 },
    ];
    const balances = await fetchTreasuryBalances({
      treasuryContractId: "CTREASURY",
      assets,
      readBalance: async (assetId) => {
        if (assetId === "CUSDC") return BigInt(500_0000000);
        throw new Error("RPC timeout");
      },
    });

    expect(balances[0].formattedAmount).toBe("500 USDC");
    expect(balances[0].error).toBeNull();
    expect(balances[1].formattedAmount).toBe("Unavailable");
    expect(balances[1].error).toBe("RPC timeout");
  });
});
