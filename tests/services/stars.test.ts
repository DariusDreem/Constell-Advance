import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountUser } from "../../lib/constellation/types";
import { deleteStar, saveStar } from "../../lib/services/stars";
import { FakeDatabase } from "../helpers/fake-supabase";
import {
  ACHIEVED_AT,
  ALICE,
  BOB,
  CREATED_AT,
  DOMAIN_BOB,
  DOMAIN_CREATIF,
  DOMAIN_SPORT,
  domainRow,
  linkRow,
  STAR_10KM,
  STAR_5KM,
  STAR_BOB,
  STAR_NEW,
  STAR_SEMI,
  starInput,
  starRow,
  UNKNOWN_ID,
} from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/stars.ts holds the skill-tree rules (README, « Règles métier »).
 * They run on the server for every write, whether it comes from the site or
 * from the API, so they are tested here once, against an in-memory database
 * that applies row level security like Supabase does.
 */

const LOCKED = "Ce palier est verrouillé : atteins d'abord ses prérequis.";
const LOOP = "Ces prérequis créeraient une boucle entre les paliers.";
const DEPENDENTS = "Des paliers qui en dépendent sont atteints : annule-les d'abord.";
const MISSING_PREREQUISITE = "Un des prérequis n'existe plus.";

let db: FakeDatabase;

beforeEach(() => {
  db = new FakeDatabase().seed("domains", [
    domainRow(DOMAIN_SPORT, ALICE),
    domainRow(DOMAIN_CREATIF, ALICE),
    domainRow(DOMAIN_BOB, BOB),
  ]);
});

/** Puts stars in the database: `requires` lists their prerequisites. */
function givenStars(
  ...stars: { id: string; achieved?: boolean; requires?: string[]; owner?: AccountUser }[]
) {
  for (const { id, achieved = false, requires = [], owner = ALICE } of stars) {
    const domainId = owner === ALICE ? DOMAIN_SPORT : DOMAIN_BOB;
    db.seed("stars", [starRow(id, owner, { achieved, domainId })]);
    db.seed("star_prerequisites", requires.map((prerequisite) => linkRow(id, prerequisite, owner)));
  }
}

function storedStar(id: string) {
  return db.rows("stars").find((row) => row.id === id);
}

function prerequisitesOf(id: string) {
  return db
    .rows("star_prerequisites")
    .filter((link) => link.star_id === id)
    .map((link) => link.prerequisite_id)
    .sort();
}

describe("saveStar : validation des données", () => {
  it("refuse un palier sans titre et indique le champ fautif", async () => {
    // Arrange
    const input = starInput(STAR_NEW, { title: "   " });

    // Act
    const result = await saveStar(db.as(ALICE), input);

    // Assert
    expect(result).toMatchObject({
      ok: false,
      kind: "invalid",
      error: "Ce palier n'est pas valide.",
      issues: [{ path: "title", message: "Donne un titre au palier." }],
    });
    expect(db.log).toEqual([]);
  });

  it("refuse un palier qui serait son propre prérequis", async () => {
    // Arrange
    const input = starInput(STAR_NEW, { prerequisiteIds: [STAR_NEW] });

    // Act
    const result = await saveStar(db.as(ALICE), input);

    // Assert
    expect(result).toMatchObject({
      kind: "invalid",
      issues: [{ path: "prerequisiteIds", message: "Un palier ne peut pas être son propre prérequis." }],
    });
  });

  it("refuse un second domaine identique au premier", async () => {
    // Arrange
    const input = starInput(STAR_NEW, { secondaryDomainId: DOMAIN_SPORT });

    // Act
    const result = await saveStar(db.as(ALICE), input);

    // Assert
    expect(result).toMatchObject({
      kind: "invalid",
      issues: [{ path: "secondaryDomainId", message: "Le second domaine doit être différent du premier." }],
    });
  });

  it("refuse plus de 20 prérequis", async () => {
    // Arrange
    const many = Array.from(
      { length: 21 },
      (_, i) => `60000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_NEW, { prerequisiteIds: many }));

    // Assert
    expect(result).toMatchObject({
      kind: "invalid",
      issues: [{ path: "prerequisiteIds", message: "20 prérequis maximum." }],
    });
  });
});

describe("saveStar : création et modification", () => {
  it("crée un palier au nom de l'utilisateur, avec ses prérequis", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });
    const input = starInput(STAR_10KM, {
      title: "Courir 10 km",
      tier: "major",
      currentValue: 4,
      targetValue: 10,
      unit: "km",
      prerequisiteIds: [STAR_5KM],
    });

    // Act
    const result = await saveStar(db.as(ALICE), input);

    // Assert
    expect(result).toEqual({ ok: true, created: true });
    expect(storedStar(STAR_10KM)).toEqual({
      id: STAR_10KM,
      user_id: ALICE.id,
      domain_id: DOMAIN_SPORT,
      secondary_domain_id: null,
      title: "Courir 10 km",
      description: "",
      tier: "major",
      achieved_at: null,
      current_value: 4,
      target_value: 10,
      unit: "km",
      created_at: CREATED_AT,
    });
    expect(db.rows("star_prerequisites")).toEqual([linkRow(STAR_10KM, STAR_5KM, ALICE)]);
  });

  it("modifie un palier existant sans toucher à sa date de création (mode upsert)", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_5KM, { title: "Courir 5 km", createdAt: "2026-06-01T00:00:00.000Z" }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(storedStar(STAR_5KM)).toMatchObject({ title: "Courir 5 km", created_at: CREATED_AT });
  });

  it("répond « introuvable » quand on met à jour un palier qui n'existe pas (mode update)", async () => {
    // Act
    const result = await saveStar(db.as(ALICE), starInput(UNKNOWN_ID), "update");

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce palier n'existe pas." });
    expect(db.writes()).toEqual([]);
  });

  it("refuse de créer un palier dont l'identifiant existe déjà (mode create)", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM), "create");

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: "Cet identifiant est déjà utilisé." });
    expect(db.writes()).toEqual([]);
  });

  it("ne modifie que les liens de prérequis qui changent", async () => {
    // Arrange: the half marathon needs 5 km and 10 km; 10 km is swapped for a new star.
    givenStars({ id: STAR_5KM }, { id: STAR_10KM }, { id: STAR_NEW }, {
      id: STAR_SEMI,
      requires: [STAR_5KM, STAR_10KM],
    });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_SEMI, { prerequisiteIds: [STAR_5KM, STAR_NEW] }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(prerequisitesOf(STAR_SEMI)).toEqual([STAR_5KM, STAR_NEW].sort());
    const linkWrites = db.writes().filter((query) => query.table === "star_prerequisites");
    expect(linkWrites).toEqual([
      expect.objectContaining({
        operation: "delete",
        filters: [
          { kind: "eq", column: "star_id", value: STAR_SEMI },
          { kind: "eq", column: "user_id", value: ALICE.id },
          { kind: "in", column: "prerequisite_id", values: [STAR_10KM] },
        ],
      }),
      expect.objectContaining({
        operation: "insert",
        payload: [linkRow(STAR_SEMI, STAR_NEW, ALICE)],
      }),
    ]);
  });

  it("ne réécrit aucun lien quand les prérequis ne changent pas", async () => {
    // Arrange
    givenStars({ id: STAR_5KM }, { id: STAR_10KM, requires: [STAR_5KM] });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, { title: "Courir 10 km", prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(db.writes().map((query) => query.table)).toEqual(["stars"]);
  });
});

describe("saveStar : un palier verrouillé ne peut pas être atteint", () => {
  it("refuse de marquer atteint un palier dont un prérequis ne l'est pas", async () => {
    // Arrange
    givenStars({ id: STAR_5KM, achieved: false }, { id: STAR_10KM, requires: [STAR_5KM] });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOCKED });
    expect(storedStar(STAR_10KM)).toMatchObject({ achieved_at: null });
    expect(db.writes()).toEqual([]);
  });

  it("refuse dès qu'un seul des prérequis n'est pas atteint", async () => {
    // Arrange
    givenStars(
      { id: STAR_5KM, achieved: true },
      { id: STAR_10KM, achieved: false },
      { id: STAR_SEMI, requires: [STAR_5KM, STAR_10KM] },
    );

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_SEMI, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM, STAR_10KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOCKED });
  });

  it("refuse de créer un palier déjà atteint dont un prérequis ne l'est pas", async () => {
    // Arrange
    givenStars({ id: STAR_5KM, achieved: false });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_NEW, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOCKED });
    expect(storedStar(STAR_NEW)).toBeUndefined();
  });

  it("accepte de marquer atteint un palier dont tous les prérequis sont atteints", async () => {
    // Arrange
    givenStars({ id: STAR_5KM, achieved: true }, { id: STAR_10KM, requires: [STAR_5KM] });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(storedStar(STAR_10KM)).toMatchObject({ achieved_at: ACHIEVED_AT });
  });

  it("accepte de marquer atteint un palier sans prérequis", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM, { achievedAt: ACHIEVED_AT }));

    // Assert
    expect(result).toEqual({ ok: true, created: false });
  });

  it("laisse modifier un palier déjà atteint qui garde un ancien prérequis non atteint", async () => {
    // Arrange: data from before the rule, an achieved star with a pending prerequisite.
    givenStars(
      { id: STAR_5KM, achieved: false },
      { id: STAR_10KM, achieved: true, requires: [STAR_5KM] },
    );

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, {
        title: "Courir 10 km",
        achievedAt: ACHIEVED_AT,
        prerequisiteIds: [STAR_5KM],
      }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
  });

  it("refuse d'ajouter un prérequis non atteint à un palier déjà atteint", async () => {
    // Arrange
    givenStars({ id: STAR_5KM, achieved: false }, { id: STAR_10KM, achieved: true });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOCKED });
    expect(prerequisitesOf(STAR_10KM)).toEqual([]);
  });
});

describe("saveStar : les prérequis ne forment jamais de boucle", () => {
  it("refuse une boucle directe entre deux paliers", async () => {
    // Arrange: 10 km needs 5 km; 5 km would now need 10 km.
    givenStars({ id: STAR_5KM }, { id: STAR_10KM, requires: [STAR_5KM] });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_5KM, { prerequisiteIds: [STAR_10KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOOP });
    expect(prerequisitesOf(STAR_5KM)).toEqual([]);
  });

  it("refuse une boucle indirecte, à travers une chaîne de prérequis", async () => {
    // Arrange: semi → 10 km → 5 km; 5 km would now need the half marathon.
    givenStars(
      { id: STAR_5KM },
      { id: STAR_10KM, requires: [STAR_5KM] },
      { id: STAR_SEMI, requires: [STAR_10KM] },
    );

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_5KM, { prerequisiteIds: [STAR_SEMI] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: LOOP });
    expect(db.writes()).toEqual([]);
  });

  it("accepte deux chemins qui mènent au même prérequis (pas une boucle)", async () => {
    // Arrange: 10 km needs 5 km; the half marathon needs both.
    givenStars({ id: STAR_5KM }, { id: STAR_10KM, requires: [STAR_5KM] }, { id: STAR_SEMI });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_SEMI, { prerequisiteIds: [STAR_5KM, STAR_10KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
  });
});

describe("saveStar : annulation bloquée si un palier dépendant est atteint", () => {
  it("refuse de rendre « non atteint » un palier dont dépend un palier atteint", async () => {
    // Arrange
    givenStars(
      { id: STAR_5KM, achieved: true },
      { id: STAR_10KM, achieved: true, requires: [STAR_5KM] },
    );

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM, { achievedAt: null }));

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: DEPENDENTS });
    expect(storedStar(STAR_5KM)).toMatchObject({ achieved_at: ACHIEVED_AT });
  });

  it("accepte l'annulation quand les paliers dépendants ne sont pas atteints", async () => {
    // Arrange
    givenStars(
      { id: STAR_5KM, achieved: true },
      { id: STAR_10KM, achieved: false, requires: [STAR_5KM] },
    );

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM, { achievedAt: null }));

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    expect(storedStar(STAR_5KM)).toMatchObject({ achieved_at: null });
  });

  it("accepte l'annulation en partant du palier le plus haut de la chaîne", async () => {
    // Arrange
    givenStars(
      { id: STAR_5KM, achieved: true },
      { id: STAR_10KM, achieved: true, requires: [STAR_5KM] },
    );

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_10KM, { achievedAt: null, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: true, created: false });
  });
});

describe("saveStar : chacun ne voit et ne modifie que son ciel", () => {
  it("refuse un prérequis inconnu", async () => {
    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_NEW, { prerequisiteIds: [UNKNOWN_ID] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "invalid", error: MISSING_PREREQUISITE });
  });

  it("traite le palier d'un autre utilisateur comme un prérequis inexistant", async () => {
    // Arrange
    givenStars({ id: STAR_BOB, owner: BOB, achieved: true });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_NEW, { prerequisiteIds: [STAR_BOB] }),
    );

    // Assert
    expect(result).toEqual({ ok: false, kind: "invalid", error: MISSING_PREREQUISITE });
    expect(db.writes()).toEqual([]);
  });

  it("répond « introuvable » quand on modifie le palier d'un autre utilisateur (mode update)", async () => {
    // Arrange
    givenStars({ id: STAR_BOB, owner: BOB });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_BOB, { title: "Volé" }),
      "update",
    );

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
    expect(storedStar(STAR_BOB)).toMatchObject({ title: STAR_BOB, user_id: BOB.id });
  });

  it("ne remplace pas le palier d'un autre utilisateur qui porte le même identifiant (mode upsert)", async () => {
    // Arrange
    givenStars({ id: STAR_BOB, owner: BOB });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_BOB, { title: "Volé" }));

    // Assert
    expect(result).toEqual({ ok: false, kind: "conflict", error: "Cet identifiant est déjà utilisé." });
    expect(storedStar(STAR_BOB)).toMatchObject({ title: STAR_BOB, user_id: BOB.id });
  });

  it("refuse de ranger un palier dans le domaine d'un autre utilisateur", async () => {
    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_NEW, { domainId: DOMAIN_BOB }));

    // Assert
    expect(result).toEqual({
      ok: false,
      kind: "invalid",
      error: "Un centre ou un domaine cité n'existe pas.",
    });
    expect(storedStar(STAR_NEW)).toBeUndefined();
  });

  it("ne tient compte que des paliers de l'utilisateur pour décider du verrouillage", async () => {
    // Arrange: Bob's pending star must not lock or unlock anything in Alice's sky.
    givenStars({ id: STAR_BOB, owner: BOB, achieved: false }, { id: STAR_5KM });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM, { achievedAt: ACHIEVED_AT }));

    // Assert
    expect(result).toEqual({ ok: true, created: false });
    const reads = db.log.filter((query) => query.operation === "select");
    expect(reads.every((query) => query.userId === ALICE.id)).toBe(true);
  });
});

describe("saveStar : erreurs de la base de données", () => {
  it("échoue proprement si la lecture des paliers échoue", async () => {
    // Arrange
    db.failNext("stars", "select", { message: "connexion perdue" });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_NEW));

    // Assert
    expect(result).toEqual({
      ok: false,
      kind: "failed",
      error: "L'enregistrement a échoué. Réessaie dans un instant.",
    });
    expect(db.writes()).toEqual([]);
  });

  it("échoue proprement si la lecture des prérequis échoue", async () => {
    // Arrange
    db.failNext("star_prerequisites", "select", { code: "PGRST205", message: "table absente" });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_NEW));

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
    expect(db.writes()).toEqual([]);
  });

  it("échoue si l'écriture du palier échoue, sans toucher aux prérequis", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });
    db.failNext("stars", "insert", { message: "connexion perdue" });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_NEW, { prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
    expect(db.writes().filter((query) => query.table === "star_prerequisites")).toEqual([]);
  });

  it("échoue si la mise à jour du palier échoue", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });
    db.failNext("stars", "update", { message: "connexion perdue" });

    // Act
    const result = await saveStar(db.as(ALICE), starInput(STAR_5KM));

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
  });

  it("échoue si la suppression d'un ancien prérequis échoue, sans ajouter les nouveaux", async () => {
    // Arrange
    givenStars({ id: STAR_5KM }, { id: STAR_10KM }, { id: STAR_SEMI, requires: [STAR_5KM] });
    db.failNext("star_prerequisites", "delete", { message: "connexion perdue" });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_SEMI, { prerequisiteIds: [STAR_10KM] }),
    );

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
    expect(prerequisitesOf(STAR_SEMI)).toEqual([STAR_5KM]);
  });

  it("échoue si l'ajout d'un prérequis échoue, en gardant ceux qui n'ont pas changé", async () => {
    // Arrange
    givenStars({ id: STAR_5KM }, { id: STAR_10KM }, { id: STAR_SEMI, requires: [STAR_5KM] });
    db.failNext("star_prerequisites", "insert", { message: "connexion perdue" });

    // Act
    const result = await saveStar(
      db.as(ALICE),
      starInput(STAR_SEMI, { prerequisiteIds: [STAR_5KM, STAR_10KM] }),
    );

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
    expect(prerequisitesOf(STAR_SEMI)).toEqual([STAR_5KM]);
  });
});

describe("deleteStar", () => {
  it("supprime un palier de l'utilisateur", async () => {
    // Arrange
    givenStars({ id: STAR_5KM });

    // Act
    const result = await deleteStar(db.as(ALICE), STAR_5KM);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(storedStar(STAR_5KM)).toBeUndefined();
  });

  it("refuse un identifiant invalide", async () => {
    // Act
    const result = await deleteStar(db.as(ALICE), 42);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Ce palier n'est pas valide." });
  });

  it("répond « introuvable » pour le palier d'un autre utilisateur, qui reste en place", async () => {
    // Arrange
    givenStars({ id: STAR_BOB, owner: BOB });

    // Act
    const result = await deleteStar(db.as(ALICE), STAR_BOB);

    // Assert
    expect(result).toEqual({ ok: false, kind: "not_found", error: "Ce palier n'existe pas." });
    expect(storedStar(STAR_BOB)).toBeDefined();
  });
});
