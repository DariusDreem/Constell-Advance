export type Tier = "major" | "minor";

export type StarStatus = "achieved" | "available" | "locked";

export interface Domain {
  id: string;
  name: string;
  /** Hex colour, e.g. "#a78bfa". */
  color: string;
  /** Angular order around the centre, ascending. */
  position: number;
  /** Centre the domain belongs to; null for the main centre. */
  hubId: string | null;
}

/** A centre: a constellation of its own, with some of the domains around it. */
export interface Hub {
  id: string;
  name: string;
  /** Order of the constellations in the sky, ascending. */
  position: number;
  /** Centre of the constellation when placed by hand; null (or absent) when arranged automatically. */
  x?: number | null;
  y?: number | null;
}

export interface Point {
  x: number;
  y: number;
}

/** Where a centre sits in the sky once placed by hand ("main" for the main centre). */
export interface HubPlacement {
  hubId: string;
  x: number;
  y: number;
}

export interface Star {
  id: string;
  domainId: string;
  /** Optional second domain: the star then acts as a bridge between two branches. */
  secondaryDomainId: string | null;
  title: string;
  description: string;
  tier: Tier;
  /** ISO date when the milestone was reached, null while it is still pending. */
  achievedAt: string | null;
  /** Optional numeric goal: current / target, with a unit. */
  currentValue: number | null;
  targetValue: number | null;
  unit: string | null;
  createdAt: string;
  prerequisiteIds: string[];
}

export interface AccountUser {
  id: string;
  email: string;
}
