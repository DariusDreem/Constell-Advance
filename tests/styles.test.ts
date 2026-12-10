import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * app/globals.css: every animation of the stylesheet must stop when the visitor
 * asks for less motion (WCAG 2.3.3, RGAA 13.8). jsdom applies no CSS, so the
 * stylesheet is read as text: a new animation added without its reduced-motion
 * rule makes this test fail.
 */

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const REDUCED = "@media (prefers-reduced-motion: reduce)";

/** The text between the braces of the block that starts at `start`. */
function blockAt(start: number): { body: string; end: number } {
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index++) {
    if (css[index] === "{") depth++;
    if (css[index] === "}" && --depth === 0) return { body: css.slice(open + 1, index), end: index + 1 };
  }
  throw new Error(`Bloc non fermé à la position ${start}`);
}

interface Rule {
  selectors: string[];
  declarations: Map<string, string>;
}

/** The innermost rules of a stylesheet (keyframe steps included, harmlessly). */
function rulesOf(text: string): Rule[] {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(",").map((part) => part.trim().replace(/\s+/g, " ")),
    declarations: new Map(
      body
        .split(";")
        .map((declaration) => declaration.split(":"))
        .filter((parts) => parts.length >= 2)
        .map(([property, ...value]) => [property.trim(), value.join(":").trim()]),
    ),
  }));
}

const reducedStart = css.indexOf(REDUCED);
const reducedBlock = reducedStart >= 0 ? blockAt(reducedStart) : { body: "", end: -1 };
const reducedRules = rulesOf(reducedBlock.body);
const otherRules = rulesOf(css.slice(0, Math.max(reducedStart, 0)) + css.slice(reducedBlock.end));

/** The value given to `property` for `selector` inside the reduced-motion block. */
const reducedValue = (selector: string, property: string) =>
  reducedRules.find((rule) => rule.selectors.includes(selector))?.declarations.get(property);

const selectorsWith = (test: (declarations: Map<string, string>) => boolean) =>
  otherRules.filter((rule) => test(rule.declarations)).flatMap((rule) => rule.selectors);

describe("feuille de style et mouvement réduit", () => {
  it("contient un bloc pour les visiteurs qui demandent moins de mouvement", () => {
    // Assert
    expect(reducedStart).toBeGreaterThanOrEqual(0);
    expect(reducedRules.length).toBeGreaterThan(0);
  });

  it("arrête chacune des animations continues", () => {
    // Arrange
    const animated = selectorsWith((declarations) => declarations.has("animation"));
    expect(animated).toEqual(
      expect.arrayContaining([".halo-achieved", ".halo-available", ".thread", ".spin-slow", ".disk-flow"]),
    );

    // Assert
    for (const selector of animated) {
      expect({ selector, animation: reducedValue(selector, "animation") }).toEqual({ selector, animation: "none" });
    }
  });

  it("rend instantanés les déplacements et changements de taille", () => {
    // Arrange: transitions of size or position, not of colour or opacity.
    const moving = selectorsWith((declarations) =>
      /\b(width|height|transform|left|top|right|bottom)\b/.test(declarations.get("transition") ?? ""),
    );
    expect(moving).toEqual(expect.arrayContaining([".sidebar", ".star-node .star-shape"]));

    // Assert
    for (const selector of moving) {
      expect({ selector, transition: reducedValue(selector, "transition") }).toEqual({ selector, transition: "none" });
    }
  });

  it("garde les fondus, qui ne déplacent rien", () => {
    // Assert
    expect(reducedValue(".fade", "transition")).toBeUndefined();
  });

  it("laisse aux paliers accessibles un halo visible et immobile", () => {
    // Assert
    const opacity = Number(reducedValue(".halo-available", "opacity"));
    expect(opacity).toBeGreaterThanOrEqual(0.16);
    expect(opacity).toBeLessThanOrEqual(0.46);
  });
});
