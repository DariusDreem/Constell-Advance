import { beforeEach, describe, expect, it, vi } from "vitest";
import { arrangeDomains, deleteDomain, saveDomain } from "../../lib/services/domains";
import { FakeDatabase } from "../helpers/fake-supabase";
import {
  ALICE,
  BOB,
  DOMAIN_BOB,
  DOMAIN_CREATIF,
  DOMAIN_SPORT,
  domainRow,
  HUB_ALICE,
  HUB_BOB,
  hubRow,
  UNKNOWN_ID,
} from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/domains.ts: the branches of the sky. A domain belongs to one
 * user and, once the hubs migration has run, to one of that user's centres.
 */

let db: FakeDatabase;

beforeEach(() => {
  db = new FakeDatabase().seed("hubs", [hubRow(HUB_ALICE, ALICE), hubRow(HUB_BOB, BOB)]);
});

function domain(extra: Record<string, unknown> = {}) {
  return { id: DOMAIN_SPORT, name: "Sportif", color: "#7dd3fc", position: 0, ...extra };
}

describe("saveDomain", () => {
  it("crée un domaine au nom de l'utilisateur connecté", async () => {
    // Act
    const result = await saveDomain(db.as(ALICE), domain(), "create");

    // Assert
    expect(result).toEqual({ ok: true, created: true });
    expect(db.rows("domains")).toEqual([
      { id: DOMAIN_SPORT, user_id: ALICE.id, name: "Sportif", color: "#7dd3fc", position: 0 },
    ]);
  });

  it("retire les espaces autour du nom", async () => {
    // Act
    await saveDomain(db.as(ALICE), domain({ name: "  Sportif  " }));

    // Assert
    expect(db.rows("domains")[0]).toMatchObject({ name: "Sportif" });
  });

  it("n'écrit pas la colonne du centre quand elle n'est pas fournie (migration 0002 absente)", async () => {
    // Act
    await saveDomain(db.as(ALICE), domain());

    // Assert
    const [write] = db.writes();
    expect(write.payload).not.toHaveProperty("hub_id");
  });

  it("range le domaine autour d'un centre de l'utilisateur", async () => {
    // Act
    const result = await saveDomain(db.as(ALICE), domain({ hubId: HUB_ALICE }));

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")[0]).toMatchObject({ hub_id: HUB_ALICE });
  });

  it("ramène le domaine au centre principal avec un centre nul", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE, { hub_id: HUB_ALICE })]);

    // Act
    const result = await saveDomain(db.as(ALICE), domain({ hubId: null }), "update");

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(db.rows("domains")[0]).toMatchObject({ hub_id: null });
  });

  it("refuse de ranger le domaine autour du centre d'un autre utilisateur", async () => {
    // Act
    const result = await saveDomain(db.as(ALICE), domain({ hubId: HUB_BOB }));

    // Assert
    expect(result).toEqual({
      ok: false,
      kind: "invalid",
      error: "Un centre ou un domaine cité n'existe pas.",
    });
    expect(db.rows("domains")).toEqual([]);
  });

  it.each([
    ["un nom vide", { name: " " }, "name"],
    ["un nom de plus de 40 caractères", { name: "x".repeat(41) }, "name"],
    ["une couleur qui n'est pas #rrggbb", { color: "bleu" }, "color"],
    ["une position négative", { position: -1 }, "position"],
    ["un identifiant qui n'est pas un UUID", { id: "abc" }, "id"],
  ])("refuse %s", async (_label, extra, path) => {
    // Act
    const result = await saveDomain(db.as(ALICE), domain(extra));

    // Assert
    expect(result).toMatchObject({
      ok: false,
      kind: "invalid",
      error: "Ce domaine n'est pas valide.",
      issues: [expect.objectContaining({ path })],
    });
    expect(db.log).toEqual([]);
  });

  it("répond « introuvable » pour modifier le domaine d'un autre utilisateur", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB, { name: "À Bob" })]);

    // Act
    const result = await saveDomain(db.as(ALICE), domain({ id: DOMAIN_BOB }), "update");

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce domaine n'existe pas." });
    expect(db.rows("domains").find((row) => row.id === DOMAIN_BOB)).toMatchObject({ name: "À Bob" });
  });
});

describe("deleteDomain", () => {
  it("supprime un domaine de l'utilisateur", async () => {
    // Arrange
    db.seed("domains", [domainRow(DOMAIN_SPORT, ALICE)]);

    // Act
    const result = await deleteDomain(db.as(ALICE), DOMAIN_SPORT);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")).toEqual([]);
  });

  it("refuse un identifiant invalide", async () => {
    // Act
    const result = await deleteDomain(db.as(ALICE), "abc");

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Ce domaine n'est pas valide." });
  });

  it("répond « introuvable » pour un domaine inconnu", async () => {
    // Act
    const result = await deleteDomain(db.as(ALICE), UNKNOWN_ID);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce domaine n'existe pas." });
  });
});

describe("arrangeDomains", () => {
  beforeEach(() => {
    db.seed("domains", [
      domainRow(DOMAIN_SPORT, ALICE, { position: 0, hub_id: null }),
      domainRow(DOMAIN_CREATIF, ALICE, { position: 1, hub_id: null }),
      domainRow(DOMAIN_BOB, BOB, { position: 0, hub_id: null }),
    ]);
  });

  it("enregistre le nouvel ordre et le nouveau centre des domaines déplacés", async () => {
    // Act
    const result = await arrangeDomains(db.as(ALICE), [
      { id: DOMAIN_CREATIF, position: 0 },
      { id: DOMAIN_SPORT, position: 1, hubId: HUB_ALICE },
    ]);

    // Assert
    expect(result).toEqual({ ok: true });
    const byId = new Map(db.rows("domains").map((row) => [row.id, row]));
    expect(byId.get(DOMAIN_CREATIF)).toMatchObject({ position: 0, hub_id: null });
    expect(byId.get(DOMAIN_SPORT)).toMatchObject({ position: 1, hub_id: HUB_ALICE });
  });

  it("ne change pas le centre d'un domaine quand il n'est pas fourni", async () => {
    // Act
    await arrangeDomains(db.as(ALICE), [{ id: DOMAIN_SPORT, position: 3 }]);

    // Assert
    const [write] = db.writes();
    expect(write.payload).toEqual({ position: 3 });
  });

  it.each([
    ["le domaine d'un autre utilisateur", DOMAIN_BOB],
    ["un domaine inconnu", UNKNOWN_ID],
  ])("refuse tout l'ordre s'il contient %s, sans rien déplacer", async (_label, foreignId) => {
    // Act
    const result = await arrangeDomains(db.as(ALICE), [
      { id: DOMAIN_SPORT, position: 7 },
      { id: foreignId, position: 9 },
    ]);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Un de ces domaines n'existe pas." });
    expect(db.writes()).toEqual([]);
    expect(db.rows("domains").find((row) => row.id === DOMAIN_BOB)).toMatchObject({ position: 0 });
  });

  it("accepte un domaine cité deux fois", async () => {
    // Act
    const result = await arrangeDomains(db.as(ALICE), [
      { id: DOMAIN_SPORT, position: 1 },
      { id: DOMAIN_SPORT, position: 2 },
    ]);

    // Assert
    expect(result).toEqual({ ok: true });
  });

  it("échoue si la vérification des domaines échoue", async () => {
    // Arrange
    db.failNext("domains", "select", { code: "08006", message: "connection failure" });

    // Act
    const result = await arrangeDomains(db.as(ALICE), [{ id: DOMAIN_SPORT, position: 1 }]);

    // Assert
    expect(result).toMatchObject({ ok: false });
    expect(db.writes()).toEqual([]);
  });

  it("refuse un ordre invalide sans rien écrire", async () => {
    // Act
    const result = await arrangeDomains(db.as(ALICE), [{ id: DOMAIN_SPORT, position: 1.5 }]);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Cet ordre n'est pas valide." });
    expect(db.log).toEqual([]);
  });

  it("échoue si une des mises à jour échoue", async () => {
    // Arrange
    db.failNext("domains", "update", { code: "42703", message: "column hub_id does not exist" });

    // Act
    const result = await arrangeDomains(db.as(ALICE), [
      { id: DOMAIN_SPORT, position: 1, hubId: HUB_ALICE },
      { id: DOMAIN_CREATIF, position: 0 },
    ]);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });
});
