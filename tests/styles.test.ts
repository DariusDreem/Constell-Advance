import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * app/globals.css: every animation of the stylesheet must stop when the visitor
 * asks their system for less motion (WCAG 2.3.3) or pauses the animations
 * (WCAG 2.2.2, RGAA 13.8). jsdom applies no CSS, so the stylesheet is read as
 * text: a new animation added without its rules in both blocks makes this test
 * fail.
 */

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The text between the braces of the block that starts at `start`. */
function blockAt(start: number): { body: string; start: number; end: number } {
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index++) {
    if (css[index] === "{") depth++;
    if (css[index] === "}" && --depth === 0) return { body: css.slice(open + 1, index), start, end: index + 1 };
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

const BLOCKS = {
  "le réglage système « réduire les animations »": "@media (prefers-reduced-motion: reduce)",
  "le bouton « Mettre les animations en pause »": ':root[data-animations="paused"]',
};

const blocks = Object.values(BLOCKS)
  .map((opening) => css.indexOf(opening))
  .filter((start) => start >= 0)
  .map(blockAt)
  .sort((a, b) => a.start - b.start);

/** Everything outside the two blocks: where the animations are declared. */
const outside = blocks.reduce(
  (text, block, index) => text + css.slice(index === 0 ? 0 : blocks[index - 1].end, block.start),
  "",
) + css.slice(blocks.at(-1)?.end ?? 0);
const otherRules = rulesOf(outside);

const selectorsWith = (test: (declarations: Map<string, string>) => boolean) =>
  otherRules.filter((rule) => test(rule.declarations)).flatMap((rule) => rule.selectors);

/** The value of `property` in the rule for `selector`, outside the two blocks. */
const valueOf = (selector: string, property: string) =>
  otherRules.find((rule) => rule.selectors.includes(selector))?.declarations.get(property);

describe("feuille de style et clavier", () => {
  it("cache les liens d'évitement au-dessus de la page jusqu'à ce qu'ils reçoivent le focus", () => {
    // Assert
    expect(valueOf(".skip-link", "position")).toBe("fixed");
    expect(valueOf(".skip-link", "transform")).toBe("translateY(-200%)");
    expect(valueOf(".skip-link:focus", "transform")).toBe("none");
  });

  it("entoure d'un anneau tout contrôle atteint au clavier, champs compris", () => {
    // Arrange: the selector list of :where() holds commas, so it is read as one piece.
    const ring = otherRules.find(
      (rule) => rule.selectors.join(", ") === ":where(a, button, input, select, textarea, summary, [tabindex]):focus-visible",
    );

    // Assert
    expect(ring?.declarations.get("outline")).toMatch(/^2px solid #/);
    expect(selectorsWith((declarations) => declarations.get("outline") === "none")).toEqual([
      ".star-node",
      ".hub-handle",
      '[tabindex="-1"]:focus',
    ]);
  });

  it("montre l'anneau dessiné des étoiles et des centres seulement au focus clavier", () => {
    // Assert
    expect(valueOf(".focus-ring", "opacity")).toBe("0");
    expect(valueOf(":focus-visible > .focus-ring", "opacity")).toBe("1");
  });

  it("souligne en permanence les liens placés dans le texte, pas seulement au survol (RGAA 10.6)", () => {
    // Arrange: every component and page of the site
    const sources = ["components", "app"].flatMap((folder) =>
      readdirSync(new URL(`../${folder}/`, import.meta.url), { recursive: true, encoding: "utf8" })
        .filter((file) => file.endsWith(".tsx"))
        .map((file) => readFileSync(new URL(`../${folder}/${file.replaceAll("\\", "/")}`, import.meta.url), "utf8")),
    );

    // Assert
    expect(valueOf(".link", "text-decoration-line")).toBe("underline");
    expect(sources.length).toBeGreaterThan(10);
    expect(sources.filter((source) => source.includes("hover:underline"))).toEqual([]);
  });

  it("montre les boutons secondaires d'une ligne au survol comme au clavier, sans les retirer de la page", () => {
    // Assert
    expect(valueOf(".reveal-on-hover", "opacity")).toBe("0");
    expect(valueOf(".group:focus-within .reveal-on-hover", "opacity")).toBe("1");
    expect(selectorsWith((declarations) => declarations.get("display") === "none")).toEqual([]);
  });
});

describe.each(Object.entries(BLOCKS))("feuille de style et %s", (_, opening) => {
  const start = css.indexOf(opening);
  const rules = start >= 0 ? rulesOf(blockAt(start).body) : [];
  /** The value given to `property` for `selector` inside the block. */
  const valueIn = (selector: string, property: string) =>
    rules.find((rule) => rule.selectors.includes(selector))?.declarations.get(property);

  it("contient un bloc de règles", () => {
    // Assert
    expect(start).toBeGreaterThanOrEqual(0);
    expect(rules.length).toBeGreaterThan(0);
  });

  it("arrête chacune des animations continues", () => {
    // Arrange
    const animated = selectorsWith((declarations) => declarations.has("animation"));
    expect(animated).toEqual(
      expect.arrayContaining([".halo-achieved", ".halo-available", ".thread", ".spin-slow", ".disk-flow"]),
    );

    // Assert
    for (const selector of animated) {
      expect({ selector, animation: valueIn(selector, "animation") }).toEqual({ selector, animation: "none" });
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
      expect({ selector, transition: valueIn(selector, "transition") }).toEqual({ selector, transition: "none" });
    }
  });

  it("garde les fondus, qui ne déplacent rien", () => {
    // Assert
    expect(valueIn(".fade", "transition")).toBeUndefined();
  });

  it("laisse aux paliers accessibles un halo visible et immobile", () => {
    // Assert
    const opacity = Number(valueIn(".halo-available", "opacity"));
    expect(opacity).toBeGreaterThanOrEqual(0.16);
    expect(opacity).toBeLessThanOrEqual(0.46);
  });
});
