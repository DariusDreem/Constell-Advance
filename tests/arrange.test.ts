import { describe, expect, it } from "vitest";
import { hubToken, placementsFromOrder } from "../lib/constellation/arrange";
import { MAIN_HUB_ID } from "../lib/constellation/sky";

describe("placementsFromOrder", () => {
  it("gives each domain the centre of the header above it, and its rank under it", () => {
    const tokens = [hubToken(MAIN_HUB_ID), "a", "b", hubToken("h1"), "c", hubToken("h2")];
    expect(placementsFromOrder(tokens)).toEqual([
      { id: "a", hubId: null, position: 0 },
      { id: "b", hubId: null, position: 1 },
      { id: "c", hubId: "h1", position: 0 },
    ]);
  });

  it("moves a domain dragged under another centre's header into that centre", () => {
    // "b" was dragged from the main centre to just below the header of h1.
    const tokens = [hubToken(MAIN_HUB_ID), "a", hubToken("h1"), "b", "c"];
    expect(placementsFromOrder(tokens)).toEqual([
      { id: "a", hubId: null, position: 0 },
      { id: "b", hubId: "h1", position: 0 },
      { id: "c", hubId: "h1", position: 1 },
    ]);
  });

  it("puts a domain dragged above the first header into the first centre", () => {
    const tokens = ["x", hubToken("h1"), "a", hubToken("h2"), "b"];
    expect(placementsFromOrder(tokens)).toEqual([
      { id: "x", hubId: "h1", position: 0 },
      { id: "a", hubId: "h1", position: 1 },
      { id: "b", hubId: "h2", position: 0 },
    ]);
  });

  it("keeps everything in the main centre when the list has no header", () => {
    expect(placementsFromOrder(["a", "b"])).toEqual([
      { id: "a", hubId: null, position: 0 },
      { id: "b", hubId: null, position: 1 },
    ]);
  });
});
