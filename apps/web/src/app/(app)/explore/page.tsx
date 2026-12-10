"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CommunityAvatar } from "@/components/CommunityAvatar";
import { AppButton } from "@/components/ui/AppButton";
import { AppLinkButton } from "@/components/ui/AppLinkButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { LiveStatus } from "@/components/ui/LiveStatus";
import { SkeletonCommunityRow } from "@/components/ui/Skeleton";
import { useCommunityRegistry } from "@/lib/community/CommunityRegistryProvider";
import {
  measureCommunityActivity,
  rankExploreCommunities,
  type CommunityActivityMetrics,
  type ExploreCommunityEntry,
} from "@/lib/community/explore";
import { isCommunityFactoryConfigured } from "@/lib/community/registry";
import type { Community } from "@/lib/community/types";
import { truncateMiddle } from "@/lib/truncate";

function ExploreCommunityRow({ entry }: { entry: ExploreCommunityEntry }) {
  const { community, metrics, activityScore } = entry;
  const name =
    community.metadata?.name ??
    `Community ${truncateMiddle(community.record.id, 8, 6)}`;
  const description =
    community.metadata?.description ?? "No public description provided yet.";

  return (
    <article className="min-w-0 rounded-xl border border-slate-800 bg-[#151b2b] p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <CommunityAvatar
            communityId={community.record.id}
            name={name}
            logo={community.metadata?.logo}
          />
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-base font-semibold text-slate-100 [overflow-wrap:anywhere]">
              {name}
            </h3>
            <p className="mt-1 line-clamp-2 break-words text-xs text-slate-400">
              {description}
            </p>
            <dl className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
              <div>
                <dt className="inline text-slate-500">Proposals: </dt>
                <dd className="inline font-mono">{metrics.proposalCount}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">Votes: </dt>
                <dd className="inline font-mono">{metrics.recentVoteCount}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">Score: </dt>
                <dd className="inline font-mono text-indigo-300">{activityScore}</dd>
              </div>
              <div>
                <dt className="inline text-slate-500">Last activity: </dt>
                <dd className="inline">
                  {metrics.lastActivityAt
                    ? metrics.lastActivityAt.slice(0, 10)
                    : "No recent activity"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <AppLinkButton
            href={`/communities/${community.record.id}`}
            tone="primary"
          >
            Open community
          </AppLinkButton>
          <AppLinkButton
            href={`/community?community=${community.record.id}`}
            tone="secondary"
          >
            Join / mint
          </AppLinkButton>
        </div>
      </div>
    </article>
  );
}

export default function ExplorePage() {
  const registry = useCommunityRegistry();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [metricsById, setMetricsById] = useState<
    Record<string, CommunityActivityMetrics>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [factoryConfigured] = useState(() => isCommunityFactoryConfigured());

  const loadExplore = useCallback(async () => {
    if (!factoryConfigured) {
      setLoading(false);
      setError(
        "Community factory is not configured for this network. Check deployment readiness settings.",
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const page = await registry.list(null, 50);
      setCommunities(page.communities);
      const settled = await Promise.allSettled(
        page.communities.map(async (community) => ({
          id: community.record.id,
          metrics: await measureCommunityActivity(community.record.governorContract),
        })),
      );
      const nextMetrics: Record<string, CommunityActivityMetrics> = {};
      for (const item of settled) {
        if (item.status === "fulfilled") {
          nextMetrics[item.value.id] = item.value.metrics;
        }
      }
      setMetricsById(nextMetrics);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Explore catalog could not reach the factory registry.",
      );
    } finally {
      setLoading(false);
    }
  }, [factoryConfigured, registry]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadExplore(), 0);
    return () => window.clearTimeout(timer);
  }, [loadExplore]);

  const ranked = useMemo(
    () => rankExploreCommunities(communities, metricsById),
    [communities, metricsById],
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl px-4 py-8 sm:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-100 sm:text-3xl">
            Explore active communities
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Public directory ranked by recent on-chain proposals and votes. Browse freely without connecting a wallet.
          </p>
        </div>
        <Link
          href="/communities"
          className="text-sm font-medium text-indigo-300 underline-offset-2 hover:underline"
        >
          Manage communities
        </Link>
      </div>

      {loading && (
        <>
          <LiveStatus className="sr-only">
            Loading active communities ranking…
          </LiveStatus>
          <div className="mt-6 space-y-3" aria-hidden="true">
            <SkeletonCommunityRow />
            <SkeletonCommunityRow />
          </div>
        </>
      )}

      {error && (
        <section
          role="alert"
          className="mt-6 rounded-xl border border-rose-800/70 bg-rose-950/40 p-5"
        >
          <h2 className="text-base font-semibold text-rose-100">
            Explore catalog unavailable
          </h2>
          <p className="mt-1 text-sm text-rose-200">{error}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <AppButton
              type="button"
              tone="danger"
              onClick={() => void loadExplore()}
            >
              Retry Explore
            </AppButton>
            <AppLinkButton href="/communities" tone="secondary">
              Go to communities directory
            </AppLinkButton>
          </div>
        </section>
      )}

      {!loading && !error && ranked.active.length === 0 && ranked.inactive.length === 0 && (
        <div className="mt-6">
          <EmptyState
            title="No communities found yet"
            action={
              <AppLinkButton href="/communities/create" tone="primary">
                Launch first community
              </AppLinkButton>
            }
          >
            Deployed communities appear here automatically as soon as they register in the CommunityFactory.
          </EmptyState>
        </div>
      )}

      {!loading && !error && ranked.active.length > 0 && (
        <section aria-labelledby="active-communities-heading" className="mt-8">
          <h2
            id="active-communities-heading"
            className="text-lg font-semibold text-slate-100"
          >
            Most active ({ranked.active.length})
          </h2>
          <div className="mt-3 space-y-3">
            {ranked.active.map((entry) => (
              <ExploreCommunityRow key={entry.community.record.id} entry={entry} />
            ))}
          </div>
        </section>
      )}

      {!loading && !error && ranked.inactive.length > 0 && (
        <section aria-labelledby="all-communities-heading" className="mt-8">
          <h2
            id="all-communities-heading"
            className="text-lg font-semibold text-slate-100"
          >
            All communities ({ranked.inactive.length})
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Registered communities with zero recent proposal or vote events yet.
          </p>
          <div className="mt-3 space-y-3">
            {ranked.inactive.map((entry) => (
              <ExploreCommunityRow key={entry.community.record.id} entry={entry} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
