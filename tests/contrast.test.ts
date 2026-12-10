import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOMAIN_COLOR_NAMES,
  DOMAIN_COLORS,
  LOCKED_STAR_COLOR,
  SECTOR_LABEL_OPACITY,
  STAR_FILL_OPACITY,
  STAR_LABEL_OPACITY,
} from "../lib/constellation/palette";
import { contrastRatio, FIELD, hex, over, PANEL, SKY, WHITE } from "./helpers/contrast";

/*
 * Colour contrast (WCAG 1.4.3 and 1.4.11, RGAA 3.2 and 3.3): 4.5:1 for text,
 * 3:1 for the shapes and borders that carry information. Measured against the
 * lightest point of the sky, where contrast is lowest. Text over the sky is
 * checked from the constants of lib/constellation/palette.ts, text in panels
 * from the Tailwind classes of the components and the rules of globals.css.
 */

const TEXT = 4.5;
const GRAPHIC = 3;
const ROOT = new URL("..", import.meta.url);
const css = readFileSync(new URL("app/globals.css", ROOT), "utf8");

const sources = ["components", "app"].flatMap((folder) =>
  readdirSync(new URL(folder, ROOT), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => join(folder, file)),
);

describe("mesure du contraste", () => {
  it("suit la définition WCAG", () => {
    // Act & Assert
    expect(contrastRatio(WHITE, [0, 0, 0])).toBe(21);
    expect(contrastRatio(hex("#777777"), WHITE)).toBeCloseTo(4.48, 2);
    expect(contrastRatio(SKY, SKY)).toBe(1);
  });

  it("reconstruit le ciel et les panneaux à partir de la feuille de style", () => {
    // Assert: if one of these values changes in globals.css, update tests/helpers/contrast.ts.
    expect(css).toContain("rgb(109 40 217 / 0.26)");
    expect(css).toContain("rgb(30 16 64 / 0.55)");
    expect(css).toContain("#0a0518 50%");
    expect(css).toContain("background: rgb(4 2 12 / 0.48)");
    expect(css).toContain("background: rgb(255 255 255 / 0.05)");
  });
});

describe("contraste dans le ciel", () => {
  it.each(DOMAIN_COLORS.map((colour) => [DOMAIN_COLOR_NAMES[colour], colour]))(
    "lit le nom d'un secteur %s sur sa teinte",
    (_, colour) => {
      // Arrange: the sector is tinted with its own colour, at most 15 % × 0.75.
      const tint = over(hex(colour), 0.15 * 0.75, SKY);

      // Act & Assert
      expect(contrastRatio(over(hex(colour), SECTOR_LABEL_OPACITY.rest, tint), tint)).toBeGreaterThanOrEqual(TEXT);
    },
  );

  it.each(Object.entries(STAR_LABEL_OPACITY))("lit le nom d'un palier au statut « %s »", (_, opacity) => {
    // Act & Assert
    expect(contrastRatio(over(WHITE, opacity, SKY), SKY)).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(Object.entries(STAR_FILL_OPACITY))("distingue la forme d'un palier au statut « %s »", (status, opacity) => {
    // Arrange
    const colour = status === "locked" ? hex(LOCKED_STAR_COLOR) : WHITE;

    // Act & Assert
    expect(contrastRatio(over(colour, opacity, SKY), SKY)).toBeGreaterThanOrEqual(GRAPHIC);
  });
});

describe("contraste des contrôles", () => {
  it("rend l'anneau de focus visible sur le ciel et dans les panneaux", () => {
    // Arrange
    const ring = /:focus-visible\s*\{\s*outline:\s*2px solid (#[0-9a-f]{6})/.exec(css)?.[1] as string;

    // Act & Assert
    expect(contrastRatio(hex(ring), SKY)).toBeGreaterThanOrEqual(GRAPHIC);
    expect(contrastRatio(hex(ring), PANEL)).toBeGreaterThanOrEqual(GRAPHIC);
  });

  it("dessine les champs d'un bord visible et lit leur texte indicatif", () => {
    // Arrange
    const border = Number(/\.field \{[^}]*border: 1px solid rgb\(255 255 255 \/ ([\d.]+)\)/.exec(css)?.[1]);
    const placeholder = Number(/\.field::placeholder \{\s*color: rgb\(255 255 255 \/ ([\d.]+)\)/.exec(css)?.[1]);

    // Act & Assert
    expect(contrastRatio(over(WHITE, border, PANEL), PANEL)).toBeGreaterThanOrEqual(GRAPHIC);
    expect(contrastRatio(over(WHITE, placeholder, FIELD), FIELD)).toBeGreaterThanOrEqual(TEXT);
  });

  it("n'écrit aucun texte blanc trop pâle, sauf sur les choix désactivés", () => {
    // Arrange: every « text-white/NN » class, measured on the sky (lighter than the panels).
    const tooFaint = sources.flatMap((file) =>
      readFileSync(new URL(file.replaceAll("\\", "/"), ROOT), "utf8")
        .split("\n")
        .flatMap((line, index) =>
          [...line.matchAll(/(?<![\w:-])text-white\/(\d+)\b/g)]
            .filter(([, percent]) => contrastRatio(over(WHITE, Number(percent) / 100, SKY), SKY) < TEXT)
            // Inactive controls are exempt from the contrast rule (WCAG 1.4.3).
            .filter(() => !line.includes("cursor-not-allowed"))
            .map(([found]) => `${file}:${index + 1} ${found}`),
        ),
    );

    // Assert
    expect(sources.length).toBeGreaterThan(10);
    expect(tooFaint).toEqual([]);
  });
});
