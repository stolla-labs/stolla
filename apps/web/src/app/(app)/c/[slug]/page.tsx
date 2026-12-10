"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { CommunityDetailContent } from "@/components/community/CommunityDetailContent";
import { resolveCommunitySlugOrId } from "@/lib/community/slugs";

export default function CommunitySlugPage() {
  const params = useParams<{ slug: string }>();
  const resolution = useMemo(
    () => resolveCommunitySlugOrId(params.slug ?? ""),
    [params.slug],
  );

  if (resolution.kind === "miss") {
    return (
      <div className="mx-auto w-full min-w-0 max-w-3xl px-4 py-10">
        <section className="rounded-xl border border-slate-800 bg-[#151b2b] p-6">
          <h1 className="text-xl font-semibold text-slate-100">
            Community slug not found
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            No registered community matches <code className="font-mono">/c/{params.slug}</code> on this browser. Browse all communities or open a direct community ID URL.
          </p>
          <Link
            href="/communities"
            className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-indigo-300 hover:bg-slate-800"
          >
            Browse communities
          </Link>
        </section>
      </div>
    );
  }

  return <CommunityDetailContent communityId={resolution.communityId} />;
}
