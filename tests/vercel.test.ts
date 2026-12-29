import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * vercel.json: where the functions of the site run. In Paris, next to the
 * database, and nowhere else: the Hobby plan allows a single region, and a
 * deployment that names more of them fails before its build.
 */

describe("vercel.json", () => {
  it("fait tourner les fonctions à Paris seulement", () => {
    // Act
    const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

    // Assert
    expect(config.regions).toEqual(["cdg1"]);
  });
});
