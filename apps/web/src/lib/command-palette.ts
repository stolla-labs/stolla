import type { Community } from "@/lib/community/types";
import { getStoredProposalIds } from "@/lib/contracts";
import { truncateMiddle } from "@/lib/truncate";

export type CommandPaletteItemKind = "community" | "proposal" | "route";

export type CommandPaletteItem = {
  id: string;
  kind: CommandPaletteItemKind;
  title: string;
  subtitle: string;
  href: string;
  keywords: string;
  publicVisible: boolean;
};

export const PUBLIC_NAV_PALETTE_ITEMS: readonly CommandPaletteItem[] = [
  {
    id: "route-communities",
    kind: "route",
    title: "Communities directory",
    subtitle: "Browse all registered communities",
    href: "/communities",
    keywords: "communities directory home",
    publicVisible: true,
  },
  {
    id: "route-proposals",
    kind: "route",
    title: "Global proposals",
    subtitle: "View and vote on proposals",
    href: "/proposals",
    keywords: "proposals vote governance",
    publicVisible: true,
  },
];

export function buildCommandPaletteIndex(input: {
  communities: readonly Community[];
  watchedCommunities?: ReadonlyArray<{ id: string; name?: string }>;
  proposalIds?: readonly string[];
  connected: boolean;
}): CommandPaletteItem[] {
  const seen = new Set<string>();
  const items: CommandPaletteItem[] = [];

  for (const community of input.communities) {
    const id = community.record.id;
    const key = `community:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name =
      community.metadata?.name ?? `Community ${truncateMiddle(id, 6, 4)}`;
    items.push({
      id: key,
      kind: "community",
      title: name,
      subtitle: truncateMiddle(id, 8, 6),
      href: `/communities/${id}`,
      keywords: `${name} ${id} ${community.metadata?.description ?? ""}`,
      publicVisible: true,
    });
  }

  for (const watched of input.watchedCommunities ?? []) {
    const key = `community:${watched.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const label = watched.name ?? `Watched ${truncateMiddle(watched.id, 6, 4)}`;
    items.push({
      id: key,
      kind: "community",
      title: label,
      subtitle: "Watched community",
      href: `/communities/${watched.id}`,
      keywords: `${label} ${watched.id} watched`,
      publicVisible: input.connected,
    });
  }

  const cachedIds = input.proposalIds ?? getStoredProposalIds();
  for (const pid of cachedIds.slice(0, 20)) {
    const key = `proposal:${pid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: key,
      kind: "proposal",
      title: `Proposal ${truncateMiddle(pid, 8, 6)}`,
      subtitle: "Recent proposal",
      href: `/proposals/${pid}`,
      keywords: `proposal ${pid}`,
      publicVisible: true,
    });
  }

  for (const nav of PUBLIC_NAV_PALETTE_ITEMS) {
    items.push(nav);
  }

  return input.connected ? items : items.filter((item) => item.publicVisible);
}

export function filterCommandPaletteItems(
  items: readonly CommandPaletteItem[],
  query: string,
): CommandPaletteItem[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [...items];
  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(clean) ||
      item.subtitle.toLowerCase().includes(clean) ||
      item.keywords.toLowerCase().includes(clean),
  );
}
