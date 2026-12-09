import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteRow, writeRow } from "../../lib/services/rows";
import { FakeDatabase } from "../helpers/fake-supabase";
import { ALICE, BOB, DOMAIN_BOB, DOMAIN_SPORT, domainRow, UNKNOWN_ID } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/rows.ts writes and deletes one row of the user's sky, for the
 * domains and the centres. Its three modes match the API: upsert (the site),
 * create (POST, refuses a taken id) and update (PUT, refuses an unknown id).
 */

const MISSING = "Ce domaine n'existe pas.";
const values = { name: "Sportif", color: "#7dd3fc", position: 0 };

let db: FakeDatabase;

beforeEach(() => {
  db = new FakeDatabase();
});

describe("writeRow", () => {
  it("crée la ligne au nom de l'utilisateur connecté (mode create)", async () => {
    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_SPORT, values, "create", MISSING);

    // Assert
    expect(result).toEqual({ ok: true, created: true });
    expect(db.rows("domains")).toEqual([{ ...values, id: DOMAIN_SPORT, user_id: ALICE.id }]);
  });

  it("refuse de créer une ligne dont l'identifiant est déjà pris (mode create)", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE)]);

    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_SPORT, values, "create", MISSING);

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: "Cet identifiant est déjà utilisé." });
  });

  it("refuse un identifiant déjà pris par un autre utilisateur, sans rien lui modifier", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);

    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_BOB, values, "create", MISSING);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "conflict" });
    expect(db.rows("domains")).toEqual([domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);
  });

  it("remplace une ligne existante de l'utilisateur (mode update)", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE, { name: "Ancien nom" })]);

    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_SPORT, values, "update", MISSING);

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(db.rows("domains")[0]).toMatchObject({ name: "Sportif", user_id: ALICE.id });
  });

  it("répond « introuvable » pour mettre à jour une ligne qui n'existe pas (mode update)", async () => {
    // Act
    const result = await writeRow(db.as(ALICE), "domains", UNKNOWN_ID, values, "update", MISSING);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: MISSING });
  });

  it("répond « introuvable » pour la ligne d'un autre utilisateur, qui reste intacte (mode update)", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);

    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_BOB, values, "update", MISSING);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: MISSING });
    expect(db.rows("domains")[0]).toMatchObject({ name: "À Bob" });
  });

  it("crée puis remplace la même ligne (mode upsert, celui du site)", async () => {
    // Arrange
    const session = db.as(ALICE);

    // Act
    const first = await writeRow(session, "domains", DOMAIN_SPORT, values, "upsert", MISSING);
    const second = await writeRow(
      session,
      "domains",
      DOMAIN_SPORT,
      { ...values, name: "Course" },
      "upsert",
      MISSING,
    );

    // Assert
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(db.rows("domains")).toEqual([
      { ...values, name: "Course", id: DOMAIN_SPORT, user_id: ALICE.id },
    ]);
  });

  it("ne remplace pas la ligne d'un autre utilisateur (mode upsert)", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);

    // Act
    const result = await writeRow(db.as(ALICE), "domains", DOMAIN_BOB, values, "upsert", MISSING);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
    expect(db.rows("domains")).toEqual([domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);
  });

  it.each(["create", "upsert", "update"] as const)(
    "transmet l'erreur de la base en mode %s",
    async (mode) => {
      // Arrange
      db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE)]);
      db.failNext("domains", mode === "create" ? "insert" : mode, { message: "connexion perdue" });

      // Act
      const result = await writeRow(db.as(ALICE), "domains", DOMAIN_SPORT, values, mode, MISSING);

      // Assert
      expect(result).toMatchObject({ ok: false, kind: "failed" });
    },
  );
});

describe("deleteRow", () => {
  it("supprime la ligne de l'utilisateur", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE)]);

    // Act
    const result = await deleteRow(db.as(ALICE), "domains", DOMAIN_SPORT, "Invalide.", MISSING);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")).toEqual([]);
  });

  it("refuse un identifiant qui n'est pas un UUID, sans interroger la base", async () => {
    // Act
    const result = await deleteRow(db.as(ALICE), "domains", "pas-un-uuid", "Invalide.", MISSING);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Invalide." });
    expect(db.log).toEqual([]);
  });

  it("répond « introuvable » quand il n'y a rien à supprimer", async () => {
    // Act
    const result = await deleteRow(db.as(ALICE), "domains", UNKNOWN_ID, "Invalide.", MISSING);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: MISSING });
  });

  it("ne supprime pas la ligne d'un autre utilisateur et répond « introuvable »", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB)]);

    // Act
    const result = await deleteRow(db.as(ALICE), "domains", DOMAIN_BOB, "Invalide.", MISSING);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: MISSING });
    expect(db.rows("domains")).toHaveLength(1);
  });

  it("transmet l'erreur de la base", async () => {
    // Arrange
    db.failNext("domains", "delete", { code: "42P01", message: "relation does not exist" });

    // Act
    const result = await deleteRow(db.as(ALICE), "domains", DOMAIN_SPORT, "Invalide.", MISSING);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});
