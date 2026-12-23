import type { Community } from "./types";
import type { StellarNetworkId } from "@/lib/stellarExplorer";

function publicUri(value: string) {
  try {
    const uri = new URL(value);
    if (!["https:", "ipfs:"].includes(uri.protocol) || uri.password || uri.username ||
        uri.search || uri.hash || /webhooks?\//i.test(uri.pathname)) return null;
    return value;
  } catch {
    return null;
  }
}

export function deploymentManifest(community: Community, network: StellarNetworkId, factory?: string) {
  const { record, governance } = community;
  const deployment = record as typeof record & {
    treasuryContract?: string;
    nftWasmHash?: string;
    governorWasmHash?: string;
  };
  const hash = (value?: string) => value && /^[0-9a-f]{64}$/i.test(value) ? value : null;
  return {
    schemaVersion: 1,
    network,
    communityId: record.id,
    owner: record.communityOwner,
    contracts: {
      factory: factory || null,
      nft: record.nftContract,
      governor: record.governorContract,
      timelock: record.timelockContract ?? null,
      treasury: deployment.treasuryContract ?? null,
    },
    wasmHashes: { nft: hash(deployment.nftWasmHash), governor: hash(deployment.governorWasmHash) },
    metadata: { uri: publicUri(record.metadataUri), hash: record.metadataHash },
    governance: {
      votingDelay: governance.votingDelay,
      votingPeriod: governance.votingPeriod,
      proposalThreshold: governance.proposalThreshold,
      quorum: governance.quorum,
    },
  };
}
