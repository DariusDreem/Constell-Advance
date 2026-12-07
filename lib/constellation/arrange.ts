import { MAIN_HUB_ID } from "./sky";

/** Prefix of the entries that stand for a centre's header in the sidebar list. */
export const HUB_TOKEN = "hub:";

export const hubToken = (groupId: string): string => `${HUB_TOKEN}${groupId}`;

/** Where a domain sits: its centre (null for the main one) and its order around it. */
export interface DomainPlacement {
  id: string;
  hubId: string | null;
  position: number;
}

/**
 * Reads the sidebar's single list (centre headers and domains, in order) back
 * into placements: each domain belongs to the last centre header above it, and
 * its position is its rank under that header. A domain dragged above the first
 * header joins the first centre.
 */
export function placementsFromOrder(tokens: string[]): DomainPlacement[] {
  const firstHeader = tokens.find((token) => token.startsWith(HUB_TOKEN));
  let group = firstHeader ? firstHeader.slice(HUB_TOKEN.length) : MAIN_HUB_ID;
  const ranks = new Map<string, number>();
  const placements: DomainPlacement[] = [];
  for (const token of tokens) {
    if (token.startsWith(HUB_TOKEN)) {
      group = token.slice(HUB_TOKEN.length);
      continue;
    }
    const position = ranks.get(group) ?? 0;
    ranks.set(group, position + 1);
    placements.push({ id: token, hubId: group === MAIN_HUB_ID ? null : group, position });
  }
  return placements;
}
