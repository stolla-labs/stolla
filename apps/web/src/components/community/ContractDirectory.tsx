import { OnChainIdentifier } from "@/components/ui/OnChainIdentifier";
import type { CommunityRegistryRecord } from "@/lib/community/types";

type Deployment = Pick<CommunityRegistryRecord,
  "nftContract" | "governorContract" | "timelockContract" | "treasuryContract">;

export function ContractDirectory({ record, optionalOnly = false }: {
  record: Deployment;
  optionalOnly?: boolean;
}) {
  const entries = [
    ["NFT", record.nftContract],
    ["Governor", record.governorContract],
    ["Timelock", record.timelockContract],
    ["Treasury", record.treasuryContract],
    ["Factory", process.env.NEXT_PUBLIC_COMMUNITY_FACTORY_CONTRACT_ID?.trim()],
  ].slice(optionalOnly ? 2 : 0);
  return (
    <>
      {entries.map(([role, id]) => (
        <div key={role} className="min-w-0 rounded-lg border border-slate-800 p-3">
          <dt className="text-xs text-slate-400">{role} contract</dt>
          <dd className="mt-2">
            {id ? (
              <>
                <span className="block break-all font-mono" title={id}>{id}</span>
                <OnChainIdentifier hideValue value={id} kind="contract" label={`${role} contract`} />
              </>
            )
              : <span className="text-sm text-slate-400">Not deployed</span>}
          </dd>
        </div>
      ))}
    </>
  );
}
