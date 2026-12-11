import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteHub, placeHubs, resetHubPlacement, saveHub } from "../../lib/services/hubs";
import { FakeDatabase } from "../helpers/fake-supabase";
import { ALICE, BOB, HUB_ALICE, HUB_BOB, hubRow, UNKNOWN_ID } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/hubs.ts: the centres of the sky. The main centre has no row of
 * its own; its position, when placed by hand, is kept in sky_settings.
 */

let db: FakeDatabase;

beforeEach(() => {
  db = new FakeDatabase();
});

describe("saveHub", () => {
  it("crée un centre au nom de l'utilisateur connecté", async () => {
    // Act
    const result = await saveHub(db.as(ALICE), { id: HUB_ALICE, name: " Sport ", position: 1 }, "create");

    // Assert
    expect(result).toEqual({ ok: true, created: true });
    expect(db.rows("hubs")).toEqual([
      { id: HUB_ALICE, user_id: ALICE.id, name: "Sport", position: 1 },
    ]);
  });

  it("renomme un centre existant", async () => {
    // Arrange
    db.seed("hubs", [hubRow(HUB_ALICE, ALICE, { name: "Ancien" })]);

    // Act
    const result = await saveHub(db.as(ALICE), { id: HUB_ALICE, name: "Nouveau", position: 0 }, "update");

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(db.rows("hubs")[0]).toMatchObject({ name: "Nouveau" });
  });

  it("refuse un centre sans nom", async () => {
    // Act
    const result = await saveHub(db.as(ALICE), { id: HUB_ALICE, name: "", position: 0 });

    // Assert
    expect(result).toMatchObject({
      ok: false,
      kind: "invalid",
      error: "Ce centre n'est pas valide.",
      issues: [{ path: "name", message: "Donne un nom au centre." }],
    });
  });

  it("répond « introuvable » pour renommer le centre d'un autre utilisateur", async () => {
    // Arrange
    db.seed("hubs", [hubRow(HUB_BOB, BOB, { name: "À Bob" })]);

    // Act
    const result = await saveHub(db.as(ALICE), { id: HUB_BOB, name: "Volé", position: 0 }, "update");

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce centre n'existe pas." });
    expect(db.rows("hubs")[0]).toMatchObject({ name: "À Bob" });
  });

  it("signale une migration manquante quand la table des centres n'existe pas", async () => {
    // Arrange
    db.failNext("hubs", "upsert", { code: "PGRST205", message: "table hubs not found" });

    // Act
    const result = await saveHub(db.as(ALICE), { id: HUB_ALICE, name: "Sport", position: 0 });

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});

describe("placeHubs", () => {
  beforeEach(() => {
    db.seed("hubs", [hubRow(HUB_ALICE, ALICE), hubRow(HUB_BOB, BOB, { x: 5, y: 5 })]);
  });

  it("enregistre la position d'un centre et celle du centre principal", async () => {
    // Act
    const result = await placeHubs(db.as(ALICE), [
      { hubId: HUB_ALICE, x: 120, y: -40 },
      { hubId: "main", x: 0, y: 0 },
    ]);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("hubs").find((row) => row.id === HUB_ALICE)).toMatchObject({ x: 120, y: -40 });
    expect(db.rows("sky_settings")).toEqual([{ user_id: ALICE.id, main_x: 0, main_y: 0 }]);
  });

  it("remplace la position déjà enregistrée du centre principal", async () => {
    // Arrange
    db.seed("sky_settings", [{ user_id: ALICE.id, main_x: 1, main_y: 1 }]);

    // Act
    await placeHubs(db.as(ALICE), [{ hubId: "main", x: 7, y: 8 }]);

    // Assert
    expect(db.rows("sky_settings")).toEqual([{ user_id: ALICE.id, main_x: 7, main_y: 8 }]);
  });

  it.each([
    ["le centre d'un autre utilisateur", HUB_BOB],
    ["un centre inconnu", UNKNOWN_ID],
  ])("refuse toutes les positions si elles citent %s, sans rien enregistrer", async (_label, foreignId) => {
    // Act
    const result = await placeHubs(db.as(ALICE), [
      { hubId: HUB_ALICE, x: 1, y: 1 },
      { hubId: "main", x: 2, y: 2 },
      { hubId: foreignId, x: 999, y: 999 },
    ]);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Un de ces centres n'existe pas." });
    expect(db.writes()).toEqual([]);
    expect(db.rows("hubs").find((row) => row.id === HUB_BOB)).toMatchObject({ x: 5, y: 5 });
  });

  it("ne lit aucun centre quand seul le centre principal est placé", async () => {
    // Act
    await placeHubs(db.as(ALICE), [{ hubId: "main", x: 2, y: 2 }]);

    // Assert
    expect(db.log.filter((query) => query.table === "hubs")).toEqual([]);
  });

  it.each([
    ["une coordonnée hors limites", [{ hubId: HUB_ALICE, x: 2_000_000, y: 0 }]],
    ["un centre qui n'est ni un UUID ni « main »", [{ hubId: "autre", x: 0, y: 0 }]],
  ])("refuse %s sans rien écrire", async (_label, input) => {
    // Act
    const result = await placeHubs(db.as(ALICE), input);

    // Assert
    expect(result).toMatchObject({
      ok: false,
      kind: "invalid",
      error: "Ces positions ne sont pas valides.",
    });
    expect(db.log).toEqual([]);
  });

  it("échoue si une des écritures échoue", async () => {
    // Arrange
    db.failNext("sky_settings", "upsert", { code: "42P01", message: "relation does not exist" });

    // Act
    const result = await placeHubs(db.as(ALICE), [
      { hubId: HUB_ALICE, x: 1, y: 1 },
      { hubId: "main", x: 0, y: 0 },
    ]);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});

describe("resetHubPlacement", () => {
  beforeEach(() => {
    db.seed("hubs", [
      hubRow(HUB_ALICE, ALICE, { x: 10, y: 20 }),
      hubRow(HUB_BOB, BOB, { x: 5, y: 5 }),
    ]);
    db.seed("sky_settings", [
      { user_id: ALICE.id, main_x: 0, main_y: 0 },
      { user_id: BOB.id, main_x: 3, main_y: 3 },
    ]);
  });

  it("efface les positions placées à la main de l'utilisateur, et seulement les siennes", async () => {
    // Act
    const result = await resetHubPlacement(db.as(ALICE));

    // Assert
    expect(result).toEqual({ ok: true });
    const byId = new Map(db.rows("hubs").map((row) => [row.id, row]));
    expect(byId.get(HUB_ALICE)).toMatchObject({ x: null, y: null });
    expect(byId.get(HUB_BOB)).toMatchObject({ x: 5, y: 5 });
    expect(db.rows("sky_settings")).toEqual([{ user_id: BOB.id, main_x: 3, main_y: 3 }]);
  });

  it("échoue si l'effacement des positions des centres échoue", async () => {
    // Arrange
    db.failNext("hubs", "update", { message: "connexion perdue" });

    // Act
    const result = await resetHubPlacement(db.as(ALICE));

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
  });

  it("échoue si l'effacement de la position du centre principal échoue", async () => {
    // Arrange
    db.failNext("sky_settings", "delete", { code: "42P01", message: "relation does not exist" });

    // Act
    const result = await resetHubPlacement(db.as(ALICE));

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});

describe("deleteHub", () => {
  it("supprime un centre de l'utilisateur", async () => {
    // Arrange
    db.seed("hubs", [hubRow(HUB_ALICE, ALICE)]);

    // Act
    const result = await deleteHub(db.as(ALICE), HUB_ALICE);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("hubs")).toEqual([]);
  });

  it("refuse un identifiant invalide", async () => {
    // Act
    const result = await deleteHub(db.as(ALICE), null);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Ce centre n'est pas valide." });
  });

  it("répond « introuvable » pour le centre d'un autre utilisateur", async () => {
    // Arrange
    db.seed("hubs", [hubRow(HUB_BOB, BOB)]);

    // Act
    const result = await deleteHub(db.as(ALICE), HUB_BOB);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce centre n'existe pas." });
    expect(db.rows("hubs")).toHaveLength(1);
  });

  it("répond « introuvable » pour un centre inconnu", async () => {
    // Act
    const result = await deleteHub(db.as(ALICE), UNKNOWN_ID);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
  });
});
