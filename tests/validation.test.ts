import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import {
  arrangementSchema,
  credentialsSchema,
  domainSchema,
  hubPlacementSchema,
  hubSchema,
  idSchema,
  starSchema,
} from "../lib/validation";

/*
 * lib/validation.ts: the Zod schemas that check every input, from the site's
 * forms and from the API. The same rules are repeated as CHECK constraints in
 * the migrations; the schemas refuse first, with a message for the user.
 */

const ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const DOMAIN = "00000000-0000-4000-8000-0000000000d1";
const OTHER_DOMAIN = "00000000-0000-4000-8000-0000000000d2";

/** The messages of a refused input, by field path. */
function refusal(schema: ZodType, input: unknown): Record<string, string> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return {};
  return Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), issue.message]));
}

function accepts(schema: ZodType, input: unknown): boolean {
  return schema.safeParse(input).success;
}

const domain = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  name: "Sportif",
  color: "#7dd3fc",
  position: 0,
  ...extra,
});

const star = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  domainId: DOMAIN,
  secondaryDomainId: null,
  title: "Courir 10 km",
  description: "",
  tier: "major",
  achievedAt: null,
  currentValue: null,
  targetValue: null,
  unit: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  prerequisiteIds: [],
  ...extra,
});

describe("domainSchema", () => {
  it("accepte un domaine valide et retire les espaces autour du nom", () => {
    // Act
    const parsed = domainSchema.parse(domain({ name: "  Sportif " }));

    // Assert
    expect(parsed).toEqual(domain());
  });

  it.each([
    ["absent (migration 0002 non exécutée)", undefined],
    ["nul (centre principal)", null],
    ["un UUID", OTHER_ID],
  ])("accepte un centre %s", (_label, hubId) => {
    // Act & Assert
    expect(accepts(domainSchema, domain({ hubId }))).toBe(true);
  });

  it.each([
    ["un nom vide", { name: "   " }, "name", "Donne un nom au domaine."],
    ["un nom de 41 caractères", { name: "x".repeat(41) }, "name", "40 caractères maximum."],
  ])("refuse %s avec un message pour l'utilisateur", (_label, extra, path, message) => {
    // Act
    const issues = refusal(domainSchema, domain(extra));

    // Assert
    expect(issues).toEqual({ [path]: message });
  });

  it("accepte un nom de 40 caractères (limite incluse)", () => {
    // Act & Assert
    expect(accepts(domainSchema, domain({ name: "x".repeat(40) }))).toBe(true);
  });

  it.each(["#7dd3fc", "#7DD3FC"])("accepte la couleur %s", (color) => {
    // Act & Assert
    expect(accepts(domainSchema, domain({ color }))).toBe(true);
  });

  it.each(["7dd3fc", "#7dd3f", "#7dd3fcc", "#ggg000", "bleu"])("refuse la couleur %s", (color) => {
    // Act & Assert
    expect(refusal(domainSchema, domain({ color }))).toHaveProperty("color");
  });

  it.each([0, 999])("accepte la position %d", (position) => {
    // Act & Assert
    expect(accepts(domainSchema, domain({ position }))).toBe(true);
  });

  it.each([-1, 1000, 1.5])("refuse la position %d", (position) => {
    // Act & Assert
    expect(refusal(domainSchema, domain({ position }))).toHaveProperty("position");
  });
});

describe("hubSchema", () => {
  it("accepte un centre valide", () => {
    // Act & Assert
    expect(accepts(hubSchema, { id: ID, name: "Vie pro", position: 0 })).toBe(true);
  });

  it("refuse un centre sans nom", () => {
    // Act
    const issues = refusal(hubSchema, { id: ID, name: "", position: 0 });

    // Assert
    expect(issues).toEqual({ name: "Donne un nom au centre." });
  });
});

describe("starSchema", () => {
  it("accepte un palier valide", () => {
    // Act & Assert
    expect(accepts(starSchema, star())).toBe(true);
  });

  it.each([
    ["un titre vide", { title: " " }, "title", "Donne un titre au palier."],
    ["un titre de 81 caractères", { title: "x".repeat(81) }, "title", "80 caractères maximum."],
    ["une description de 2 001 caractères", { description: "x".repeat(2001) }, "description", "2 000 caractères maximum."],
    ["une valeur actuelle négative", { currentValue: -1 }, "currentValue", "La valeur actuelle ne peut pas être négative."],
    ["un objectif nul", { targetValue: 0 }, "targetValue", "L'objectif doit être supérieur à zéro."],
    ["une unité de 13 caractères", { unit: "x".repeat(13) }, "unit", "12 caractères maximum."],
    ["21 prérequis", { prerequisiteIds: Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`) }, "prerequisiteIds", "20 prérequis maximum."],
  ])("refuse %s avec un message pour l'utilisateur", (_label, extra, path, message) => {
    // Act
    const issues = refusal(starSchema, star(extra));

    // Assert
    expect(issues).toEqual({ [path]: message });
  });

  it.each([
    ["un titre de 80 caractères", { title: "x".repeat(80) }],
    ["une description de 2 000 caractères", { description: "x".repeat(2000) }],
    ["une valeur actuelle nulle", { currentValue: 0 }],
    ["une unité de 12 caractères", { unit: "x".repeat(12) }],
    ["20 prérequis", { prerequisiteIds: Array.from({ length: 20 }, (_, i) => `00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`) }],
  ])("accepte %s (limite incluse)", (_label, extra) => {
    // Act & Assert
    expect(accepts(starSchema, star(extra))).toBe(true);
  });

  it("refuse un palier qui est son propre prérequis", () => {
    // Act
    const issues = refusal(starSchema, star({ prerequisiteIds: [ID] }));

    // Assert
    expect(issues).toEqual({ prerequisiteIds: "Un palier ne peut pas être son propre prérequis." });
  });

  it("refuse un second domaine identique au premier", () => {
    // Act
    const issues = refusal(starSchema, star({ secondaryDomainId: DOMAIN }));

    // Assert
    expect(issues).toEqual({ secondaryDomainId: "Le second domaine doit être différent du premier." });
  });

  it("accepte un palier à cheval sur deux domaines différents", () => {
    // Act & Assert
    expect(accepts(starSchema, star({ secondaryDomainId: OTHER_DOMAIN }))).toBe(true);
  });

  it("refuse un prérequis qui n'est pas un UUID, en indiquant sa place dans la liste", () => {
    // Act
    const issues = refusal(starSchema, star({ prerequisiteIds: [OTHER_ID, "abc"] }));

    // Assert
    expect(Object.keys(issues)).toEqual(["prerequisiteIds.1"]);
  });

  it.each(["major", "minor"])("accepte le type de palier %s", (tier) => {
    // Act & Assert
    expect(accepts(starSchema, star({ tier }))).toBe(true);
  });

  it("refuse un type de palier inconnu", () => {
    // Act & Assert
    expect(refusal(starSchema, star({ tier: "epic" }))).toHaveProperty("tier");
  });

  it.each(["2026-12-08T10:00:00Z", "2026-12-08T10:00:00.000Z"])(
    "accepte la date d'atteinte %s (ISO 8601 en UTC)",
    (achievedAt) => {
      // Act & Assert
      expect(accepts(starSchema, star({ achievedAt }))).toBe(true);
    },
  );

  it.each(["2026-12-08", "2026-12-08T10:00:00+01:00", "8 décembre 2026"])(
    "refuse la date d'atteinte %s",
    (achievedAt) => {
      // Act & Assert
      expect(refusal(starSchema, star({ achievedAt }))).toHaveProperty("achievedAt");
    },
  );
});

describe("credentialsSchema", () => {
  it.each([
    ["8 caractères (minimum)", "x".repeat(8)],
    ["72 caractères (maximum de bcrypt, utilisé par Supabase Auth)", "x".repeat(72)],
    ["36 lettres accentuées, soit 72 octets", "é".repeat(36)],
  ])("accepte un mot de passe de %s", (_label, password) => {
    // Act & Assert
    expect(accepts(credentialsSchema, { email: "alice@exemple.fr", password })).toBe(true);
  });

  it.each([
    ["un mot de passe de 7 caractères", { email: "alice@exemple.fr", password: "x".repeat(7) }, "password"],
    ["un mot de passe de 73 caractères", { email: "alice@exemple.fr", password: "x".repeat(73) }, "password"],
    // bcrypt counts bytes: 37 accented letters are 37 characters but 74 bytes.
    ["37 lettres accentuées (74 octets)", { email: "alice@exemple.fr", password: "é".repeat(37) }, "password"],
    ["19 émojis (76 octets)", { email: "alice@exemple.fr", password: "🔭".repeat(19) }, "password"],
    ["un email invalide", { email: "alice@", password: "motdepasse" }, "email"],
    ["un email absent", { email: null, password: "motdepasse" }, "email"],
  ])("refuse %s", (_label, input, path) => {
    // Act & Assert
    expect(refusal(credentialsSchema, input)).toHaveProperty(path);
  });
});

describe("idSchema", () => {
  it.each([
    ["un UUID", ID, true],
    ["un texte quelconque", "abc", false],
    ["un nombre", 42, false],
    ["une injection SQL", "1' OR '1'='1", false],
  ])("%s : accepté = %s", (_label, input, expected) => {
    // Act & Assert
    expect(accepts(idSchema, input)).toBe(expected);
  });
});

describe("hubPlacementSchema", () => {
  it("accepte le centre principal (« main ») et un centre désigné par son UUID", () => {
    // Act & Assert
    expect(
      accepts(hubPlacementSchema, [
        { hubId: "main", x: 0, y: 0 },
        { hubId: ID, x: -1_000_000, y: 1_000_000 },
      ]),
    ).toBe(true);
  });

  it.each([
    ["un centre qui n'est ni « main » ni un UUID", [{ hubId: "principal", x: 0, y: 0 }]],
    ["une coordonnée au-delà d'un million", [{ hubId: "main", x: 1_000_001, y: 0 }]],
    ["plus de 100 positions", Array.from({ length: 101 }, () => ({ hubId: "main", x: 0, y: 0 }))],
  ])("refuse %s", (_label, input) => {
    // Act & Assert
    expect(accepts(hubPlacementSchema, input)).toBe(false);
  });
});

describe("arrangementSchema", () => {
  it("accepte un ordre de domaines, avec ou sans changement de centre", () => {
    // Act & Assert
    expect(
      accepts(arrangementSchema, [
        { id: ID, position: 0 },
        { id: OTHER_ID, position: 1, hubId: null },
      ]),
    ).toBe(true);
  });

  it.each([
    ["une position décimale", [{ id: ID, position: 0.5 }]],
    ["plus de 200 domaines", Array.from({ length: 201 }, () => ({ id: ID, position: 0 }))],
  ])("refuse %s", (_label, input) => {
    // Act & Assert
    expect(accepts(arrangementSchema, input)).toBe(false);
  });
});
