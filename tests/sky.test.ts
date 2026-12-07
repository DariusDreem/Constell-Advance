import { describe, expect, it } from "vitest";
import {
  computeSky,
  domainAtSkyPoint,
  hubAtPoint,
  MAIN_HUB_ID,
} from "../lib/constellation/sky";
import type { Domain, Hub, Star } from "../lib/constellation/types";
import { DEMO_DOMAINS, DEMO_HUBS, DEMO_STARS } from "../lib/demo";

const hub = (id: string, position: number): Hub => ({ id, name: id.toUpperCase(), position });
const domain = (id: string, hubId: string | null, position = 0): Domain => ({
  id,
  name: id,
  color: "#ffffff",
  position,
  hubId,
});

let clock = 0;
function star(id: string, domainId: string, prerequisiteIds: string[] = []): Star {
  clock += 1;
  return {
    id,
    domainId,
    secondaryDomainId: null,
    title: id,
    description: "",
    tier: "minor",
    achievedAt: null,
    currentValue: null,
    targetValue: null,
    unit: null,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, clock)).toISOString(),
    prerequisiteIds,
  };
}

describe("computeSky", () => {
  it("keeps a single centre at the origin when there is no other centre", () => {
    const sky = computeSky([], [domain("a", null), domain("b", null, 1)], [star("s", "a")]);
    expect(sky.hubs.map((h) => [h.id, h.x, h.y])).toEqual([[MAIN_HUB_ID, 0, 0]]);
    expect(sky.places.get("s")?.hubId).toBe(MAIN_HUB_ID);
  });

  it("gives each centre its own constellation, without overlap", () => {
    const hubs = [hub("h1", 0), hub("h2", 1), hub("h3", 2)];
    const domains = [
      domain("a", null),
      domain("b", "h1"),
      domain("c", "h1", 1),
      domain("d", "h2"),
      domain("e", "h3"),
    ];
    const stars = domains.flatMap((d) => [star(`${d.id}1`, d.id), star(`${d.id}2`, d.id, [`${d.id}1`])]);
    const sky = computeSky(hubs, domains, stars);

    expect(sky.hubs.map((h) => h.id)).toEqual([MAIN_HUB_ID, "h1", "h2", "h3"]);
    expect(sky.hubs.find((h) => h.id === "h1")?.domainIds).toEqual(["b", "c"]);
    for (let i = 0; i < sky.hubs.length; i++) {
      for (let j = i + 1; j < sky.hubs.length; j++) {
        const p = sky.hubs[i];
        const q = sky.hubs[j];
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(p.radius + q.radius);
      }
    }
    // Every star is drawn inside its centre's circle.
    for (const [, place] of sky.places) {
      const owner = sky.hubs.find((h) => h.id === place.hubId)!;
      expect(Math.hypot(place.x - owner.x, place.y - owner.y)).toBeLessThan(owner.radius);
    }
  });

  it("is deterministic and independent of input order", () => {
    const first = computeSky(DEMO_HUBS, DEMO_DOMAINS, DEMO_STARS);
    const again = computeSky([...DEMO_HUBS].reverse(), [...DEMO_DOMAINS].reverse(), [...DEMO_STARS].reverse());
    expect(again.hubs.map((h) => [h.id, h.x, h.y, h.radius])).toEqual(
      first.hubs.map((h) => [h.id, h.x, h.y, h.radius]),
    );
    expect(again.threads).toEqual(first.threads);
  });

  it("hides the main centre once every domain has moved to another centre", () => {
    const sky = computeSky([hub("h1", 0)], [domain("a", "h1")], []);
    expect(sky.hubs.map((h) => h.id)).toEqual(["h1"]);
  });

  it("shows a new, empty centre so it can be filled", () => {
    const sky = computeSky([hub("h1", 0)], [domain("a", null)], []);
    expect(sky.hubs.map((h) => [h.id, h.domainIds.length])).toEqual([
      [MAIN_HUB_ID, 1],
      ["h1", 0],
    ]);
  });

  it("sends the domains of a deleted centre back to the main one", () => {
    const sky = computeSky([], [domain("a", "gone")], [star("s", "a")]);
    expect(sky.hubs.map((h) => h.id)).toEqual([MAIN_HUB_ID]);
    expect(sky.places.get("s")?.hubId).toBe(MAIN_HUB_ID);
  });

  it("links a prerequisite in another centre with a thread, not inside the constellation", () => {
    const domains = [domain("a", null), domain("b", "h1")];
    const stars = [star("a1", "a"), star("b1", "b", ["a1"])];
    const sky = computeSky([hub("h1", 0)], domains, stars);

    expect(sky.threads.map((t) => [t.fromId, t.toId])).toEqual([["a1", "b1"]]);
    // Inside its own centre, b1 is a first star, attached to its centre.
    const own = sky.hubs.find((h) => h.id === "h1")!.layout;
    expect(own.links.map((l) => [l.kind, l.fromId, l.toId])).toEqual([["trunk", null, "b1"]]);
    // The thread starts and ends on the two stars.
    const thread = sky.threads[0];
    expect(thread.points[0]).toEqual({ x: sky.places.get("a1")!.x, y: sky.places.get("a1")!.y });
    expect(thread.points.at(-1)).toEqual({ x: sky.places.get("b1")!.x, y: sky.places.get("b1")!.y });
  });

  it("does not draw a link already implied through another centre", () => {
    // c1 needs a1 and b1; b1 (other centre) already needs a1: only b1 → c1 is drawn.
    const domains = [domain("a", null), domain("b", "h1")];
    const stars = [star("a1", "a"), star("b1", "b", ["a1"]), star("c1", "a", ["a1", "b1"])];
    const sky = computeSky([hub("h1", 0)], domains, stars);

    const main = sky.hubs.find((h) => h.id === MAIN_HUB_ID)!.layout;
    expect(main.links.some((l) => l.fromId === "a1" && l.toId === "c1")).toBe(false);
    expect(sky.threads.map((t) => [t.fromId, t.toId]).sort()).toEqual([
      ["a1", "b1"],
      ["b1", "c1"],
    ]);
  });

  it("keeps centres where they were put by hand", () => {
    const hubs = [{ ...hub("h1", 0), x: 2000, y: -500 }];
    const sky = computeSky(hubs, [domain("a", null), domain("b", "h1")], [], { x: -300, y: 100 });
    expect(sky.manual).toBe(true);
    expect(sky.hubs.map((h) => [h.id, h.x, h.y])).toEqual([
      [MAIN_HUB_ID, -300, 100],
      ["h1", 2000, -500],
    ]);
  });

  it("adds a centre without a position to the right of the others, without overlap", () => {
    const hubs = [{ ...hub("h1", 0), x: 0, y: 0 }, hub("h2", 1)];
    const sky = computeSky(hubs, [domain("b", "h1"), domain("c", "h2")], [], null);
    const [first, second] = sky.hubs;
    expect(first.id).toBe("h1");
    expect(second.id).toBe("h2");
    expect(second.x).toBeGreaterThan(first.x + first.radius);
    expect(second.y).toBe(0);
  });

  it("pushes aside a constellation dropped on top of another", () => {
    const hubs = [
      { ...hub("h1", 0), x: 0, y: 0 },
      { ...hub("h2", 1), x: 50, y: 0 },
    ];
    const sky = computeSky(hubs, [domain("b", "h1"), domain("c", "h2")], [], null);
    const [p, q] = sky.hubs;
    expect([p.x, p.y]).toEqual([0, 0]); // the earlier one stays put
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(p.radius + q.radius);
    expect(q.x).toBeGreaterThan(0); // pushed in the direction it was dropped
  });

  it("finds the centre and the domain under a point", () => {
    const sky = computeSky(DEMO_HUBS, DEMO_DOMAINS, DEMO_STARS);
    for (const h of sky.hubs) {
      expect(hubAtPoint(sky, h.x, h.y)?.id).toBe(h.id);
      const sector = h.layout.sectors[0];
      const x = h.x + Math.cos(sector.midAngle) * 200;
      const y = h.y + Math.sin(sector.midAngle) * 200;
      expect(domainAtSkyPoint(sky, x, y)).toBe(sector.domainId);
    }
    expect(hubAtPoint(sky, sky.bounds.maxX + 500, 0)).toBeNull();
  });
});
