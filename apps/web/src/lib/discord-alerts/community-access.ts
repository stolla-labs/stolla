import { communityRegistry, isCommunityId } from "@/lib/community/registry";
import type { DiscordCommunityRef } from "./types";

export type CommunityLookup = (communityId: string) => Promise<DiscordCommunityRef | null>;
export type CommunityList = () => Promise<DiscordCommunityRef[]>;

async function defaultLookup(communityId: string): Promise<DiscordCommunityRef | null> {
  if (!isCommunityId(communityId)) return null;
  const result = await communityRegistry.get(communityId);
  if (result.status !== "found") return null;
  return {
    id: result.community.record.id,
    owner: result.community.record.communityOwner,
    governorContract: result.community.record.governorContract,
    name: result.community.metadata?.name ?? null,
  };
}

async function defaultList(): Promise<DiscordCommunityRef[]> {
  const communities: DiscordCommunityRef[] = [];
  let cursor: number | null = null;
  for (let page = 0; page < 50; page += 1) {
    const result = await communityRegistry.list(cursor, 50);
    for (const community of result.communities) {
      communities.push({
        id: community.record.id,
        owner: community.record.communityOwner,
        governorContract: community.record.governorContract,
        name: community.metadata?.name ?? null,
      });
    }
    if (result.nextCursor === null) break;
    cursor = result.nextCursor;
  }
  return communities;
}

let lookupCommunity: CommunityLookup = defaultLookup;
let listCommunities: CommunityList = defaultList;

export function getCommunityLookup(): CommunityLookup {
  return lookupCommunity;
}

export function getCommunityList(): CommunityList {
  return listCommunities;
}

/** Test-only override so API routes do not need live RPC. */
export function setDiscordCommunityAccessForTests(options: {
  lookup?: CommunityLookup;
  list?: CommunityList;
}): void {
  lookupCommunity = options.lookup ?? defaultLookup;
  listCommunities = options.list ?? defaultList;
}

export function resetDiscordCommunityAccessForTests(): void {
  lookupCommunity = defaultLookup;
  listCommunities = defaultList;
}

export function ownerAddressFromRequest(request: Request): string {
  return request.headers.get("x-stolla-owner-address")?.trim() ?? "";
}
