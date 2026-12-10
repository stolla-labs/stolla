import { createReadOnlyNftClient } from "@/lib/contracts";
import { fetchMemberRoster, type NftRosterClient } from "./roster";

export type DelegateLeaderboardEntry = {
  address: string;
  votingPower: bigint;
  delegatorCount: number;
};

export type DelegateStatementRecord = {
  address: string;
  statement: string;
  updatedAt: string;
};

export type NftDelegatesClient = NftRosterClient & {
  get_delegate?: (args: {
    account: string;
  }) => Promise<{ result?: string | null | undefined }>;
  get_votes?: (args: {
    account: string;
  }) => Promise<{ result?: bigint | number | string | null | undefined }>;
};

export type DelegateSortField = "power" | "delegators";

export const DELEGATE_STATEMENT_MAX_LENGTH = 280;

function statementStorageKey(communityId: string): string {
  return `stolla:delegate-statements:v1:${communityId}`;
}

function toBigIntVotes(raw: bigint | number | string | null | undefined): bigint {
  if (typeof raw === "bigint") return raw;
  if (typeof raw === "number" && Number.isFinite(raw)) return BigInt(Math.max(0, Math.floor(raw)));
  if (typeof raw === "string" && /^\d+$/.test(raw)) return BigInt(raw);
  return BigInt(0);
}

/**
 * Aggregates active delegates from NFT holders (`owner_of` -> `get_delegate` -> `get_votes`).
 * Members whose `get_delegate` is `None` hold zero delegated voting power and are excluded
 * from the active delegate leaderboard.
 */
export async function fetchDelegatesLeaderboard({
  nftContractId,
  client,
  maxTokensToQuery,
}: {
  nftContractId: string;
  client?: NftDelegatesClient;
  maxTokensToQuery?: number;
}): Promise<DelegateLeaderboardEntry[]> {
  if (!nftContractId) return [];

  const nftClient =
    client ??
    (createReadOnlyNftClient(nftContractId) as unknown as NftDelegatesClient);

  const roster = await fetchMemberRoster({
    nftContractId,
    client: nftClient,
    maxTokensToQuery,
  });
  if (roster.members.length === 0) return [];

  const delegatorMap = new Map<string, number>();

  await Promise.all(
    roster.members.map(async (member) => {
      if (typeof nftClient.get_delegate !== "function") return;
      try {
        const res = await nftClient.get_delegate({ account: member.address });
        const delegatee = typeof res?.result === "string" ? res.result.trim() : "";
        if (!delegatee) return;
        delegatorMap.set(delegatee, (delegatorMap.get(delegatee) ?? 0) + 1);
      } catch {
        // Ignore single-account read failure so other delegates still appear.
      }
    }),
  );

  if (delegatorMap.size === 0) return [];

  const entries = await Promise.all(
    Array.from(delegatorMap.entries()).map(async ([address, delegatorCount]) => {
      let votingPower = BigInt(0);
      if (typeof nftClient.get_votes === "function") {
        try {
          const votesRes = await nftClient.get_votes({ account: address });
          votingPower = toBigIntVotes(votesRes?.result);
        } catch {
          votingPower = BigInt(0);
        }
      }
      return {
        address,
        votingPower,
        delegatorCount,
      };
    }),
  );

  return entries.sort((a, b) => {
    if (b.votingPower !== a.votingPower) {
      return b.votingPower > a.votingPower ? 1 : -1;
    }
    if (b.delegatorCount !== a.delegatorCount) {
      return b.delegatorCount - a.delegatorCount;
    }
    return a.address.localeCompare(b.address);
  });
}

export function filterAndSortDelegates(
  entries: readonly DelegateLeaderboardEntry[],
  options: {
    query?: string;
    sortBy?: DelegateSortField;
    statements?: Record<string, DelegateStatementRecord>;
  } = {},
): DelegateLeaderboardEntry[] {
  const q = options.query?.trim().toLowerCase() ?? "";
  const sortBy = options.sortBy ?? "power";

  const filtered = q
    ? entries.filter((entry) => {
        const stmt = options.statements?.[entry.address]?.statement ?? "";
        return (
          entry.address.toLowerCase().includes(q) ||
          stmt.toLowerCase().includes(q)
        );
      })
    : [...entries];

  return filtered.sort((a, b) => {
    if (sortBy === "delegators" && b.delegatorCount !== a.delegatorCount) {
      return b.delegatorCount - a.delegatorCount;
    }
    if (b.votingPower !== a.votingPower) {
      return b.votingPower > a.votingPower ? 1 : -1;
    }
    if (b.delegatorCount !== a.delegatorCount) {
      return b.delegatorCount - a.delegatorCount;
    }
    return a.address.localeCompare(b.address);
  });
}

/**
 * Local community overlay for optional delegate platform statements
 * (signed-free UX v1; persisted per communityId in localStorage).
 */
export function readDelegateStatements(
  communityId: string,
): Record<string, DelegateStatementRecord> {
  if (typeof window === "undefined" || !communityId) return {};
  try {
    const raw = window.localStorage.getItem(statementStorageKey(communityId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, DelegateStatementRecord> = {};
    for (const [address, record] of Object.entries(parsed as Record<string, unknown>)) {
      if (!record || typeof record !== "object") continue;
      const item = record as Partial<DelegateStatementRecord>;
      if (typeof item.address === "string" && typeof item.statement === "string") {
        out[address] = {
          address: item.address,
          statement: item.statement,
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveDelegateStatement(
  communityId: string,
  address: string,
  statement: string,
): Record<string, DelegateStatementRecord> {
  const cleanAddress = address.trim();
  if (!cleanAddress) {
    throw new Error("Connect your wallet to publish a delegate statement.");
  }
  const cleanStatement = statement.trim();
  if (!cleanStatement) {
    throw new Error("Delegate statement cannot be empty.");
  }
  if (cleanStatement.length > DELEGATE_STATEMENT_MAX_LENGTH) {
    throw new Error(
      `Delegate statement must be ${DELEGATE_STATEMENT_MAX_LENGTH} characters or fewer.`,
    );
  }
  const existing = readDelegateStatements(communityId);
  const next: Record<string, DelegateStatementRecord> = {
    ...existing,
    [cleanAddress]: {
      address: cleanAddress,
      statement: cleanStatement,
      updatedAt: new Date().toISOString(),
    },
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(statementStorageKey(communityId), JSON.stringify(next));
  }
  return next;
}
