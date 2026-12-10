"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { truncateMiddle } from "@/lib/truncate";
import {
  fetchRecentTreasurySpends,
  fetchTreasuryBalances,
  getConfiguredTreasuryAssets,
  readTreasuryContractId,
  type BalanceReader,
  type ExecutedTreasurySpend,
  type TreasuryAssetBalance,
  type TreasuryAssetConfig,
} from "@/lib/treasury/overview";

export function CommunityTreasuryPanel({
  communityId,
  governorContractId,
  treasuryContractId: treasuryProp,
  assets: assetsProp,
  readBalance,
  spends: spendsProp,
}: {
  communityId: string;
  governorContractId: string;
  treasuryContractId?: string | null;
  assets?: TreasuryAssetConfig[];
  readBalance?: BalanceReader;
  spends?: ExecutedTreasurySpend[];
}) {
  const treasuryContractId =
    treasuryProp !== undefined ? treasuryProp : readTreasuryContractId(communityId);
  const assets = assetsProp ?? getConfiguredTreasuryAssets();

  const [balances, setBalances] = useState<TreasuryAssetBalance[]>([]);
  const [spends, setSpends] = useState<ExecutedTreasurySpend[]>(spendsProp ?? []);
  const [loading, setLoading] = useState(Boolean(treasuryContractId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!treasuryContractId) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      Promise.all([
        fetchTreasuryBalances({
          treasuryContractId,
          assets,
          readBalance,
        }),
        spendsProp !== undefined
          ? Promise.resolve(spendsProp)
          : fetchRecentTreasurySpends({
              communityId,
              governorContractId,
              treasuryContractId,
              assets,
            }).catch(() => []),
      ])
        .then(([nextBalances, nextSpends]) => {
          if (!active) return;
          setBalances(nextBalances);
          setSpends(nextSpends);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setError(
            err instanceof Error ? err.message : "Could not load treasury data.",
          );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [assets, communityId, governorContractId, readBalance, spendsProp, treasuryContractId]);

  if (!treasuryContractId) {
    return (
      <section
        aria-labelledby="community-treasury-heading"
        className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="community-treasury-heading" className="font-semibold text-slate-100">
              Community treasury
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              No Treasury contract is configured for this community yet.
            </p>
          </div>
          <AppLinkButton href={`/communities/${communityId}/settings`} tone="secondary">
            Configure treasury
          </AppLinkButton>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="community-treasury-heading"
      className="mt-6 rounded-xl border border-slate-800 bg-[#151b2b] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="community-treasury-heading" className="font-semibold text-slate-100">
          Community treasury
        </h2>
        <span
          className="font-mono text-xs text-slate-400"
          title={treasuryContractId}
        >
          {truncateMiddle(treasuryContractId, 8, 6)}
        </span>
      </div>

      {loading && (
        <p className="mt-3 text-sm text-slate-400">Loading treasury balances…</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {error}
        </p>
      )}

      {!loading && !error && (
        <>
          {balances.length > 0 ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {balances.map((item) => (
                <div
                  key={item.contractId}
                  className="rounded-lg border border-slate-800 bg-[#0b0f19] p-3"
                >
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    {item.symbol} balance
                  </dt>
                  <dd className="mt-1 font-mono text-base font-semibold text-slate-100">
                    {item.formattedAmount}
                  </dd>
                  {item.error && (
                    <p className="mt-1 text-xs text-amber-300">{item.error}</p>
                  )}
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-slate-400">
              No treasury asset contracts configured (USDC / XLM).
            </p>
          )}

          <div className="mt-5 border-t border-slate-800 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Recent executed spends
            </h3>
            {spends.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No executed treasury spend proposals recorded yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {spends.map((spend) => (
                  <li
                    key={`${spend.proposalId}-${spend.recipient}-${spend.rawAmount.toString()}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f19] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-emerald-300">
                        {spend.formattedAmount}
                      </span>{" "}
                      <span className="text-slate-400">to</span>{" "}
                      <span className="font-mono text-slate-200" title={spend.recipient}>
                        {truncateMiddle(spend.recipient, 6, 4)}
                      </span>
                      {spend.executedAt && (
                        <span className="ml-2 text-slate-500">
                          ({spend.executedAt.slice(0, 10)})
                        </span>
                      )}
                    </div>
                    <Link
                      href={spend.proposalHref}
                      className="text-indigo-300 underline underline-offset-2 hover:text-indigo-200"
                    >
                      View proposal
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
