import Link from "next/link";
import { VERIFIED_BADGE_DISCLAIMER } from "@/lib/community/verified";

export default function VerifiedCommunitiesPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-slate-200">
      <h1 className="text-2xl font-semibold text-white">
        Stolla Verified Community Criteria
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-300">
        {VERIFIED_BADGE_DISCLAIMER}
      </p>

      <section className="mt-6 space-y-3 rounded-xl border border-slate-800 bg-[#151b2b] p-5 text-sm">
        <h2 className="text-base font-medium text-white">Review bar</h2>
        <ul className="list-disc space-y-2 pl-5 text-slate-300">
          <li>
            Community contract IDs (NFT and Governor) match the official project
            announcements and public registry metadata.
          </li>
          <li>
            Metadata URI resolves cleanly with accurate project name,
            description, and external links.
          </li>
          <li>
            No impersonation of existing Stellar ecosystem projects or
            misleading governance claims.
          </li>
        </ul>
      </section>

      <div className="mt-6">
        <Link
          href="/communities"
          className="text-sm text-indigo-300 hover:text-indigo-200 hover:underline"
        >
          Back to communities
        </Link>
      </div>
    </main>
  );
}
