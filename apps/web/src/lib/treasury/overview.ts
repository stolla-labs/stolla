import { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { Address, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import { config, requireRpcConfig, stellarNetwork } from "@/lib/stellar";
import {
  decodeProposalActions,
  type TreasuryPaymentAction,
} from "@/lib/proposal-actions/decode";
import { decodeProposalEvent } from "@/lib/proposal-events/decode";
import { getProposalEvents } from "@/lib/proposal-events/query";

export type TreasuryAssetConfig = {
  symbol: string;
  contractId: string;
  decimals: number;
};

export type TreasuryAssetBalance = {
  symbol: string;
  contractId: string;
  decimals: number;
  rawAmount: bigint | null;
  formattedAmount: string;
  error: string | null;
};

export type ExecutedTreasurySpend = {
  proposalId: string;
  proposalHref: string;
  assetContract: string;
  assetSymbol: string;
  recipient: string;
  rawAmount: bigint;
  formattedAmount: string;
  reference: string | null;
  executedAt: string | null;
};

export type BalanceReader = (
  assetContractId: string,
  treasuryContractId: string,
) => Promise<bigint>;

const STELLAR_SAC_DECIMALS = 7;

export function getConfiguredTreasuryAssets(
  network: "testnet" | "mainnet" = stellarNetwork,
): TreasuryAssetConfig[] {
  const assets: TreasuryAssetConfig[] = [];
  const usdc = process.env.NEXT_PUBLIC_USDC_SAC_CONTRACT_ID?.trim();
  const xlm = process.env.NEXT_PUBLIC_XLM_SAC_CONTRACT_ID?.trim();
  if (usdc) {
    assets.push({ symbol: "USDC", contractId: usdc, decimals: STELLAR_SAC_DECIMALS });
  }
  if (xlm) {
    assets.push({
      symbol: network === "mainnet" ? "XLM" : "XLM",
      contractId: xlm,
      decimals: STELLAR_SAC_DECIMALS,
    });
  }
  return assets;
}

export function formatTokenAmount(
  rawAmount: bigint,
  decimals = STELLAR_SAC_DECIMALS,
): string {
  const negative = rawAmount < BigInt(0);
  const abs = negative ? -rawAmount : rawAmount;
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = abs / divisor;
  const fraction = abs % divisor;
  const wholeText = whole.toLocaleString("en-US");
  if (fraction === BigInt(0) || decimals === 0) {
    return `${negative ? "-" : ""}${wholeText}`;
  }
  const fracStr = fraction
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  return `${negative ? "-" : ""}${wholeText}.${fracStr}`;
}

export async function readSacBalance(
  assetContractId: string,
  treasuryContractId: string,
): Promise<bigint> {
  const rpc = requireRpcConfig();
  const tx = await AssembledTransaction.build<unknown>({
    contractId: assetContractId,
    method: "balance",
    args: [nativeToScVal(Address.fromString(treasuryContractId))],
    networkPassphrase: rpc.networkPassphrase,
    rpcUrl: rpc.rpcUrl,
    parseResultXdr: (val) => scValToNative(val),
  });
  const res = tx.result;
  if (typeof res === "bigint") return res;
  if (typeof res === "number" && Number.isFinite(res)) return BigInt(Math.floor(res));
  if (typeof res === "string" && /^-?\d+$/.test(res)) return BigInt(res);
  return BigInt(0);
}

export async function fetchTreasuryBalances({
  treasuryContractId,
  assets,
  readBalance = readSacBalance,
}: {
  treasuryContractId: string;
  assets: readonly TreasuryAssetConfig[];
  readBalance?: BalanceReader;
}): Promise<TreasuryAssetBalance[]> {
  if (!treasuryContractId || assets.length === 0) return [];

  return Promise.all(
    assets.map(async (asset) => {
      try {
        const raw = await readBalance(asset.contractId, treasuryContractId);
        return {
          symbol: asset.symbol,
          contractId: asset.contractId,
          decimals: asset.decimals,
          rawAmount: raw,
          formattedAmount: `${formatTokenAmount(raw, asset.decimals)} ${asset.symbol}`,
          error: null,
        };
      } catch (err: unknown) {
        return {
          symbol: asset.symbol,
          contractId: asset.contractId,
          decimals: asset.decimals,
          rawAmount: null,
          formattedAmount: "Unavailable",
          error: err instanceof Error ? err.message : "Could not read balance.",
        };
      }
    }),
  );
}

function assetLabelFor(
  assetContract: string,
  assets: readonly TreasuryAssetConfig[],
): { symbol: string; decimals: number } {
  const found = assets.find((a) => a.contractId === assetContract);
  return found
    ? { symbol: found.symbol, decimals: found.decimals }
    : { symbol: `${assetContract.slice(0, 6)}...`, decimals: STELLAR_SAC_DECIMALS };
}

export async function fetchRecentTreasurySpends({
  communityId,
  governorContractId,
  treasuryContractId,
  assets = [],
  limit = 5,
}: {
  communityId: string;
  governorContractId: string;
  treasuryContractId: string;
  assets?: readonly TreasuryAssetConfig[];
  limit?: number;
}): Promise<ExecutedTreasurySpend[]> {
  if (!governorContractId || !treasuryContractId || !config.rpcUrl) return [];

  const createdActions = new Map<
    string,
    { targets: string[]; functions: string[]; args: unknown[] }
  >();
  const executedProposals = new Map<string, string | null>();
  let cursor: string | undefined;

  for (let page = 0; page < 5; page++) {
    const eventPage = await getProposalEvents(governorContractId, cursor);
    for (const rawEvent of eventPage.events) {
      const decoded = decodeProposalEvent(rawEvent, {
        expectedContractId: governorContractId,
      });
      if (!decoded.ok) continue;
      const pid = decoded.event.proposalId.toLowerCase();
      if (decoded.event.kind === "proposal_created") {
        createdActions.set(pid, {
          targets: decoded.event.targets,
          functions: decoded.event.functions,
          args: decoded.event.args,
        });
      } else if (decoded.event.kind === "proposal_executed") {
        executedProposals.set(pid, rawEvent.ledgerClosedAt ?? null);
      }
    }
    if (!eventPage.cursor || eventPage.events.length === 0) break;
    cursor = eventPage.cursor;
  }

  const spends: ExecutedTreasurySpend[] = [];
  for (const [proposalId, executedAt] of executedProposals.entries()) {
    const actionRecord = createdActions.get(proposalId);
    if (!actionRecord) continue;
    const decoded = decodeProposalActions(
      actionRecord as Parameters<typeof decodeProposalActions>[0],
      { treasuryContractId },
    );
    if (decoded.kind !== "actions") continue;

    for (const action of decoded.actions) {
      if (action.kind !== "treasury_payment") continue;
      const payment = action as TreasuryPaymentAction;
      const meta = assetLabelFor(payment.asset, assets);
      spends.push({
        proposalId,
        proposalHref: `/communities/${communityId}/proposals/${proposalId}`,
        assetContract: payment.asset,
        assetSymbol: meta.symbol,
        recipient: payment.recipient,
        rawAmount: payment.amount,
        formattedAmount: `${formatTokenAmount(payment.amount, meta.decimals)} ${meta.symbol}`,
        reference: payment.reference,
        executedAt,
      });
      if (spends.length >= limit) return spends;
    }
  }

  return spends;
}

function treasuryStorageKey(communityId: string): string {
  return `stolla:community-treasury:v1:${communityId}`;
}

export function readTreasuryContractId(communityId: string): string | null {
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(treasuryStorageKey(communityId))?.trim();
      if (stored) return stored;
    } catch {
      // Ignore storage access failures
    }
  }
  return process.env.NEXT_PUBLIC_TREASURY_CONTRACT_ID?.trim() || null;
}

export function writeTreasuryContractId(communityId: string, contractId: string): void {
  if (typeof window === "undefined") return;
  const trimmed = contractId.trim();
  if (!trimmed) {
    window.localStorage.removeItem(treasuryStorageKey(communityId));
    return;
  }
  window.localStorage.setItem(treasuryStorageKey(communityId), trimmed);
}
