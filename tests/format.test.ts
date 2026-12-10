import { describe, expect, it } from "vitest";
import { formatDate, formatGoal, formatNumber, parseNumber } from "../lib/format";

/*
 * lib/format.ts writes numbers and dates the French way, and reads back what
 * the user types in the star form ("7 500,5" as well as "7500.5").
 * French groups thousands with a narrow no-break space (U+202F).
 */

const NNBSP = " ";

describe("formatNumber", () => {
  it.each([
    [7500, `7${NNBSP}500`],
    [15000, `15${NNBSP}000`],
    [0.1, "0,1"],
    [-3.5, "-3,5"],
  ])("écrit %d en français : « %s »", (value, expected) => {
    // Act
    const text = formatNumber(value);

    // Assert
    expect(text).toBe(expected);
  });

  it("arrondit à deux décimales au plus", () => {
    // Act
    const text = formatNumber(1.236);

    // Assert
    expect(text).toBe("1,24");
  });
});

describe("formatGoal", () => {
  it("écrit la progression d'un objectif chiffré avec son unité", () => {
    // Act
    const text = formatGoal(7500, 15000, "€");

    // Assert
    expect(text).toBe(`7${NNBSP}500 / 15${NNBSP}000 €`);
  });

  it("compte zéro quand rien n'a encore été fait", () => {
    // Act
    const text = formatGoal(null, 10, "km");

    // Assert
    expect(text).toBe("0 / 10 km");
  });

  it("n'ajoute pas d'espace final sans unité", () => {
    // Act
    const text = formatGoal(4, 10, null);

    // Assert
    expect(text).toBe("4 / 10");
  });
});

describe("formatDate", () => {
  it("écrit une date en toutes lettres", () => {
    // Arrange: midday UTC is the same day in every time zone from UTC-11 to UTC+11.
    const iso = "2026-12-08T12:00:00.000Z";

    // Act
    const text = formatDate(iso);

    // Assert
    expect(text).toBe("8 décembre 2026");
  });
});

describe("parseNumber", () => {
  it.each([
    ["7500", 7500],
    ["7500.5", 7500.5],
    ["7500,5", 7500.5],
    ["7 500,5", 7500.5],
    [`7${NNBSP}500`, 7500],
    ["7 500", 7500],
    ["  42  ", 42],
    ["0", 0],
    ["-5", -5],
  ])("lit « %s » comme %d", (text, expected) => {
    // Act
    const value = parseNumber(text);

    // Assert
    expect(value).toBe(expected);
  });

  it.each([
    ["un champ vide", ""],
    ["des espaces seuls", "   "],
    ["du texte", "abc"],
    ["deux séparateurs décimaux", "1,5,3"],
    ["l'infini", "Infinity"],
  ])("renvoie null pour %s", (_label, text) => {
    // Act
    const value = parseNumber(text);

    // Assert
    expect(value).toBeNull();
  });

  it("relit exactement ce que formatNumber a écrit", () => {
    // Arrange
    const values = [0, 3.5, 7500, 15000.25, 1234567.89];

    // Act
    const roundTrip = values.map((value) => parseNumber(formatNumber(value)));

    // Assert
    expect(roundTrip).toEqual(values);
  });
});
