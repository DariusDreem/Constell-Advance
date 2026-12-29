import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  dbFailure,
  fail,
  invalid,
  MIGRATION_MISSING,
  SAVE_FAILED,
} from "../../lib/services/result";

/*
 * lib/services/result.ts turns every refusal into one shape, { ok: false, kind, error },
 * that the Server Actions show as is and that the REST API turns into an HTTP status.
 */

describe("fail : forme commune des refus", () => {
  it("n'ajoute pas de liste de champs quand il n'y en a pas", () => {
    // Act
    const result = fail("conflict", "Refusé.");

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: "Refusé." });
  });

  it("omet une liste de champs vide", () => {
    // Act
    const result = fail("invalid", "Refusé.", []);

    // Assert
    expect(result).not.toHaveProperty("issues");
  });

  it("garde les champs refusés quand il y en a", () => {
    // Arrange
    const issues = [{ path: "title", message: "Donne un titre au palier." }];

    // Act
    const result = fail("invalid", "Refusé.", issues);

    // Assert
    expect(result).toEqual({ ok: false, kind: "invalid", error: "Refusé.", issues });
  });
});

describe("invalid : erreurs de validation", () => {
  it("liste chaque champ refusé avec son chemin pointé et son message", () => {
    // Arrange
    const schema = z.object({
      title: z.string().min(1, "Donne un titre."),
      prerequisiteIds: z.array(z.guid("Identifiant invalide.")),
    });
    const parsed = schema.safeParse({ title: "", prerequisiteIds: ["pas-un-uuid"] });
    if (parsed.success) throw new Error("The input should have been refused.");

    // Act
    const result = invalid("Ce palier n'est pas valide.", parsed.error);

    // Assert
    expect(result).toEqual({
      ok: false,
      kind: "invalid",
      error: "Ce palier n'est pas valide.",
      issues: [
        { path: "title", message: "Donne un titre." },
        { path: "prerequisiteIds.0", message: "Identifiant invalide." },
      ],
    });
  });
});

describe("dbFailure : traduction des erreurs de la base", () => {
  it.each([
    ["23505", "conflict", "Cet identifiant est déjà utilisé."],
    ["23503", "invalid", "Un centre ou un domaine cité n'existe pas."],
    ["23514", "invalid", "Une valeur ne respecte pas les règles de la base."],
    ["42P01", "unavailable", MIGRATION_MISSING],
    ["42703", "unavailable", MIGRATION_MISSING],
    ["PGRST202", "unavailable", MIGRATION_MISSING],
    ["PGRST204", "unavailable", MIGRATION_MISSING],
    ["PGRST205", "unavailable", MIGRATION_MISSING],
  ])("le code %s devient un refus « %s »", (code, kind, error) => {
    // Act
    const result = dbFailure({ code });

    // Assert
    expect(result).toEqual({ ok: false, kind, error });
  });

  it.each([
    ["un code inconnu", { code: "XX000" }],
    ["une erreur sans code (réseau)", {}],
    ["une erreur absente", null],
    ["une erreur indéfinie", undefined],
  ])("%s devient un échec générique, sans détail technique", (_label, error) => {
    // Act
    const result = dbFailure(error);

    // Assert
    expect(result).toEqual({ ok: false, kind: "failed", error: SAVE_FAILED });
  });
});
