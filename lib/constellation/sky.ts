import { computeLayout, domainAtPoint, type ConstellationLayout, type LayoutNode } from "./layout";
import { computeAncestors, impliedPrerequisites } from "./status";
import type { Domain, Hub, Point, Star } from "./types";

/** The main centre has no row in the database: it gathers the domains without a centre. */
export const MAIN_HUB_ID = "main";
export const MAIN_HUB_NAME = "Principal";

export const SKY = {
  /** Empty space between two constellations arranged automatically. */
  hubGap: 140,
  /** Smallest space kept between two constellations placed by hand. */
  minHubGap: 40,
  /** Radius kept for a centre that has no domain yet. */
  emptyRadius: 170,
  /** Constellations per row ≈ √(count × this): a little wider than tall, like a screen. */
  rowAspect: 1.6,
} as const;

export interface SkyHub {
  id: string;
  name: string;
  isMain: boolean;
  /** Centre of the constellation in sky coordinates. */
  x: number;
  y: number;
  /** Radius of the circle the constellation fits in. */
  radius: number;
  domainIds: string[];
  layout: ConstellationLayout;
}

/** A prerequisite in another centre: a thread from one constellation to the other. */
export interface SkyThread {
  id: string;
  fromId: string;
  toId: string;
  points: Point[];
  path: string;
}

export interface StarPlace {
  hubId: string;
  node: LayoutNode;
  /** Position in sky coordinates. */
  x: number;
  y: number;
}

export interface Sky {
  hubs: SkyHub[];
  threads: SkyThread[];
  places: Map<string, StarPlace>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** True when the centres were placed by hand, false when arranged automatically. */
  manual: boolean;
}

/** The shape of every visible constellation, before they are placed in the sky. */
export interface HubLayouts {
  hubs: { id: string; name: string; isMain: boolean; radius: number; domainIds: string[]; layout: ConstellationLayout }[];
  stars: Star[];
  ancestors: Map<string, Set<string>>;
}

const round = (value: number): number => {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
};

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Centre a domain belongs to; a domain pointing to a centre that no longer exists joins the main one. */
export function hubIdOf(domain: Pick<Domain, "hubId">, hubIds: Set<string>): string {
  return domain.hubId && hubIds.has(domain.hubId) ? domain.hubId : MAIN_HUB_ID;
}

/**
 * First step: one constellation per centre (laid out by `computeLayout`). This
 * is the costly part; it only depends on the centres, domains and stars.
 */
export function layoutHubs(hubs: Hub[], domains: Domain[], stars: Star[]): HubLayouts {
  const hubIds = new Set(hubs.map((hub) => hub.id));
  const groups = [
    { id: MAIN_HUB_ID, name: MAIN_HUB_NAME, isMain: true, domains: [] as Domain[] },
    ...[...hubs]
      .sort((a, b) => a.position - b.position || compareText(a.id, b.id))
      .map((hub) => ({ id: hub.id, name: hub.name, isMain: false, domains: [] as Domain[] })),
  ];
  const groupOf = new Map(groups.map((group) => [group.id, group]));
  for (const domain of domains) groupOf.get(hubIdOf(domain, hubIds))?.domains.push(domain);

  // The main centre disappears once all its domains have moved to other centres.
  const visible = groups.filter(
    (group) => !group.isMain || group.domains.length > 0 || groups.length === 1,
  );

  const domainIds = new Set(domains.map((domain) => domain.id));
  const known = stars.filter((star) => domainIds.has(star.domainId));
  const ancestors = computeAncestors(known);

  return {
    hubs: visible.map((group) => {
      const layout = computeLayout(group.domains, known, { ancestors });
      return {
        id: group.id,
        name: group.name,
        isMain: group.isMain,
        radius: group.domains.length > 0 ? layout.extent : SKY.emptyRadius,
        domainIds: group.domains.map((domain) => domain.id),
        layout,
      };
    }),
    stars: known,
    ancestors,
  };
}

/** Hand-made positions of the centres, keyed by centre id ("main" for the main centre). */
export function fixedPositions(hubs: Hub[], mainPosition: Point | null): Map<string, Point> {
  const fixed = new Map<string, Point>();
  if (mainPosition) fixed.set(MAIN_HUB_ID, mainPosition);
  for (const hub of hubs) {
    if (typeof hub.x === "number" && typeof hub.y === "number") fixed.set(hub.id, { x: hub.x, y: hub.y });
  }
  return fixed;
}

/**
 * Second step, cheap enough to run while a centre is dragged: places the
 * constellations and draws the threads between them.
 *
 * - No hand-made position: automatic rows, centred on the origin.
 * - Otherwise each centre stays where it was put; a centre without a position
 *   (a new one) is added to the right of the others. Constellations never
 *   overlap: if one grows or is dropped too close, the later one is pushed aside.
 */
export function arrangeSky(layouts: HubLayouts, fixed: Map<string, Point>): Sky {
  const items = layouts.hubs;
  const manual = items.some((item) => fixed.has(item.id));
  const centres: Point[] = manual ? placeByHand(items, fixed) : placeInRows(items);

  const skyHubs: SkyHub[] = items.map((item, index) => ({
    ...item,
    x: round(centres[index].x),
    y: round(centres[index].y),
  }));

  const places = new Map<string, StarPlace>();
  for (const hub of skyHubs) {
    for (const node of hub.layout.nodes) {
      places.set(node.starId, {
        hubId: hub.id,
        node,
        x: round(hub.x + node.x),
        y: round(hub.y + node.y),
      });
    }
  }

  // Threads between centres, for the prerequisites that are not implied by another one.
  const threads: SkyThread[] = [];
  for (const star of [...layouts.stars].sort(
    (a, b) => compareText(a.createdAt, b.createdAt) || compareText(a.id, b.id),
  )) {
    const to = places.get(star.id);
    if (!to) continue;
    const ids = [...new Set(star.prerequisiteIds)].filter((id) => id !== star.id);
    const implied = impliedPrerequisites(layouts.ancestors, ids);
    for (const id of ids) {
      const from = places.get(id);
      if (!from || from.hubId === to.hubId || implied.has(id)) continue;
      const points = arc(from, to);
      threads.push({
        id: `${id}>${star.id}`,
        fromId: id,
        toId: star.id,
        points,
        path: `M${points.map((point) => `${point.x},${point.y}`).join("L")}`,
      });
    }
  }

  const bounds = {
    minX: Math.min(...skyHubs.map((hub) => hub.x - hub.radius)),
    minY: Math.min(...skyHubs.map((hub) => hub.y - hub.radius)),
    maxX: Math.max(...skyHubs.map((hub) => hub.x + hub.radius)),
    maxY: Math.max(...skyHubs.map((hub) => hub.y + hub.radius)),
  };

  return { hubs: skyHubs, threads, places, bounds, manual };
}

/** The whole sky in one call: constellations, then their places. */
export function computeSky(
  hubs: Hub[],
  domains: Domain[],
  stars: Star[],
  mainPosition: Point | null = null,
): Sky {
  return arrangeSky(layoutHubs(hubs, domains, stars), fixedPositions(hubs, mainPosition));
}

/** Rows of constellations, each row centred, the whole block centred on the origin. */
function placeInRows(items: { radius: number }[]): Point[] {
  const perRow = Math.max(1, Math.ceil(Math.sqrt(items.length * SKY.rowAspect)));
  const centres: Point[] = [];
  let top = 0;
  for (let start = 0; start < items.length; start += perRow) {
    const row = items.slice(start, start + perRow);
    const rowRadius = Math.max(...row.map((item) => item.radius));
    const width = row.reduce((sum, item) => sum + 2 * item.radius, 0) + SKY.hubGap * (row.length - 1);
    let left = -width / 2;
    for (const item of row) {
      centres.push({ x: left + item.radius, y: top + rowRadius });
      left += 2 * item.radius + SKY.hubGap;
    }
    top += 2 * rowRadius + SKY.hubGap;
  }
  const shift = (top - SKY.hubGap) / 2;
  return centres.map((centre) => ({ x: centre.x, y: centre.y - shift }));
}

/**
 * Hand-made positions. Centres with a position are settled first, in order;
 * the others follow one by one to the right of everything already placed.
 * Each one is then pushed away from any earlier one it would overlap.
 */
function placeByHand(items: { id: string; radius: number }[], fixed: Map<string, Point>): Point[] {
  const order = [
    ...items.map((item, index) => ({ item, index })).filter(({ item }) => fixed.has(item.id)),
    ...items.map((item, index) => ({ item, index })).filter(({ item }) => !fixed.has(item.id)),
  ];
  const centres: Point[] = new Array(items.length);
  const settled: { centre: Point; radius: number }[] = [];
  for (const { item, index } of order) {
    const wanted = fixed.get(item.id);
    let centre: Point;
    if (wanted) {
      centre = { ...wanted };
    } else {
      const right = settled.reduce(
        (max, other) => Math.max(max, other.centre.x + other.radius),
        -Infinity,
      );
      centre = { x: (Number.isFinite(right) ? right + SKY.hubGap : 0) + item.radius, y: 0 };
    }
    for (let attempt = 0; attempt < 60; attempt++) {
      const clash = settled.find(
        (other) =>
          Math.hypot(centre.x - other.centre.x, centre.y - other.centre.y) <
          item.radius + other.radius + SKY.minHubGap - 0.01,
      );
      if (!clash) break;
      const dx = centre.x - clash.centre.x;
      const dy = centre.y - clash.centre.y;
      const length = Math.hypot(dx, dy);
      const direction = length > 0.001 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 };
      const distance = item.radius + clash.radius + SKY.minHubGap;
      centre = {
        x: clash.centre.x + direction.x * distance,
        y: clash.centre.y + direction.y * distance,
      };
    }
    centres[index] = centre;
    settled.push({ centre, radius: item.radius });
  }
  return centres;
}

/** Gentle curve between two stars of different centres, bowing away from the middle of the sky. */
function arc(from: Point, to: Point): Point[] {
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  let normal = { x: -dy / length, y: dx / length };
  if (normal.x * mid.x + normal.y * mid.y < 0) normal = { x: -normal.x, y: -normal.y };
  const bulge = Math.min(length * 0.18, 220);
  const control = { x: mid.x + normal.x * bulge, y: mid.y + normal.y * bulge };
  const steps = 32;
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push({
      x: round(u * u * from.x + 2 * u * t * control.x + t * t * to.x),
      y: round(u * u * from.y + 2 * u * t * control.y + t * t * to.y),
    });
  }
  return points;
}

/** Centre whose constellation contains the point, or null between constellations. */
export function hubAtPoint(sky: Sky, x: number, y: number): SkyHub | null {
  let best: SkyHub | null = null;
  let bestDistance = Infinity;
  for (const hub of sky.hubs) {
    const distance = Math.hypot(x - hub.x, y - hub.y);
    if (distance <= hub.radius && distance < bestDistance) {
      best = hub;
      bestDistance = distance;
    }
  }
  return best;
}

/** Domain whose sector contains the point, whichever constellation it is in. */
export function domainAtSkyPoint(sky: Sky, x: number, y: number): string | null {
  const hub = hubAtPoint(sky, x, y);
  return hub ? domainAtPoint(hub.layout, x - hub.x, y - hub.y) : null;
}
