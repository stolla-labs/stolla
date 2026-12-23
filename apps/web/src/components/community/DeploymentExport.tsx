"use client";

import type { Community } from "@/lib/community/types";
import { deploymentManifest } from "@/lib/community/deploymentManifest";
import { resolveStellarNetworkId } from "@/lib/stellarExplorer";

export function DeploymentExport({ community }: { community: Community }) {
  function download() {
    const manifest = deploymentManifest(
      community, resolveStellarNetworkId(), process.env.NEXT_PUBLIC_COMMUNITY_FACTORY_CONTRACT_ID,
    );
    const file = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.download = `community-${manifest.communityId}.json`;
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <button type="button" onClick={download}
      className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-white hover:bg-slate-800">
      Download deployment JSON
    </button>
  );
}
