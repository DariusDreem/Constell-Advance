import { beforeEach, describe, expect, it, vi } from "vitest";
import * as domainActions from "../../lib/actions/domains";
import * as hubActions from "../../lib/actions/hubs";
import * as starActions from "../../lib/actions/stars";
import type { Session } from "../../lib/services/session";
import { FakeDatabase } from "../helpers/fake-supabase";
import {
  ACHIEVED_AT,
  ALICE,
  BOB,
  DOMAIN_BOB,
  DOMAIN_SPORT,
  domainRow,
  HUB_ALICE,
  hubRow,
  linkRow,
  STAR_10KM,
  STAR_5KM,
  STAR_BOB,
  starInput,
  starRow,
  UNKNOWN_ID,
} from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

const session = vi.hoisted(() => ({ requireUser: vi.fn<() => Promise<Session>>() }));
vi.mock("@/lib/services/session", () => session);

/*
 * The Server Actions of the site (lib/actions/*), called as the browser calls
 * them: only the session is replaced. The real services run against the
 * in-memory database, so each test follows a write from the form to the data.
 */

const SESSION_EXPIRED = "Ta session a expiré : reconnecte-toi.";
const EXPIRED: Session = {
  ok: false,
  kind: "unauthenticated",
  error: SESSION_EXPIRED,
};

let db: FakeDatabase;

beforeEach(() => {
  vi.resetAllMocks();
  db = new FakeDatabase()
    .seed("hubs", [hubRow(HUB_ALICE, ALICE)])
    .seed("domains", [domainRow(DOMAIN_SPORT, ALICE)]);
  session.requireUser.mockResolvedValue({ ok: true, ...db.as(ALICE) });
});

describe("Server Actions des paliers", () => {
  it("enregistre un palier et ses prérequis", async () => {
    // Arrange
    db.seed("stars", [starRow(STAR_5KM, ALICE)]);

    // Act
    const result = await starActions.saveStar(
      starInput(STAR_10KM, { prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("star_prerequisites")).toEqual([linkRow(STAR_10KM, STAR_5KM, ALICE)]);
  });

  it("renvoie le message de la règle métier quand un palier verrouillé est marqué atteint", async () => {
    // Arrange
    db.seed("stars", [starRow(STAR_5KM, ALICE), starRow(STAR_10KM, ALICE)]);
    db.seed("star_prerequisites", [linkRow(STAR_10KM, STAR_5KM, ALICE)]);

    // Act
    const result = await starActions.saveStar(
      starInput(STAR_10KM, { achievedAt: ACHIEVED_AT, prerequisiteIds: [STAR_5KM] }),
    );

    // Assert
    expect(result).toEqual({
      ok: false,
      error: "Ce palier est verrouillé : atteins d'abord ses prérequis.",
    });
  });

  it("refuse toute écriture quand la session a expiré", async () => {
    // Arrange
    session.requireUser.mockResolvedValue(EXPIRED);

    // Act
    const result = await starActions.saveStar(starInput(STAR_5KM));

    // Assert
    expect(result).toEqual({ ok: false, error: SESSION_EXPIRED });
    expect(db.log).toEqual([]);
  });

  it("supprime un palier", async () => {
    // Arrange
    db.seed("stars", [starRow(STAR_5KM, ALICE)]);

    // Act
    const result = await starActions.deleteStar(STAR_5KM);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("stars")).toEqual([]);
  });

  it("ne supprime pas le palier d'un autre utilisateur, même si l'action répond « fait »", async () => {
    // Arrange: deleting is idempotent, so a star that cannot be seen counts as gone.
    db.seed("domains", [domainRow(DOMAIN_BOB, BOB)]);
    db.seed("stars", [starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB })]);

    // Act
    const result = await starActions.deleteStar(STAR_BOB);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("stars")).toHaveLength(1);
  });
});

describe("Server Actions des domaines", () => {
  it("enregistre un domaine", async () => {
    // Act
    const result = await domainActions.saveDomain({
      id: DOMAIN_SPORT,
      name: "Course",
      color: "#fb7185",
      position: 2,
      hubId: HUB_ALICE,
    });

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")[0]).toMatchObject({ name: "Course", hub_id: HUB_ALICE });
  });

  it("renvoie le message de validation d'un domaine invalide", async () => {
    // Act
    const result = await domainActions.saveDomain({ id: DOMAIN_SPORT, name: "" });

    // Assert
    expect(result).toEqual({ ok: false, error: "Ce domaine n'est pas valide." });
  });

  it("enregistre l'ordre des domaines", async () => {
    // Act
    const result = await domainActions.arrangeDomains([{ id: DOMAIN_SPORT, position: 5 }]);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")[0]).toMatchObject({ position: 5 });
  });

  it("supprime un domaine", async () => {
    // Act
    const result = await domainActions.deleteDomain(DOMAIN_SPORT);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("domains")).toEqual([]);
  });
});

describe("Server Actions des centres", () => {
  it("enregistre un centre", async () => {
    // Act
    const result = await hubActions.saveHub({ id: HUB_ALICE, name: "Vie pro", position: 0 });

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("hubs")[0]).toMatchObject({ name: "Vie pro" });
  });

  it("place les centres puis revient au rangement automatique", async () => {
    // Act
    const placed = await hubActions.placeHubs([
      { hubId: HUB_ALICE, x: 10, y: 20 },
      { hubId: "main", x: 0, y: 0 },
    ]);
    const reset = await hubActions.resetHubPlacement();

    // Assert
    expect(placed).toEqual({ ok: true });
    expect(reset).toEqual({ ok: true });
    expect(db.rows("hubs")[0]).toMatchObject({ x: null, y: null });
    expect(db.rows("sky_settings")).toEqual([]);
  });

  it("supprime un centre", async () => {
    // Act
    const result = await hubActions.deleteHub(HUB_ALICE);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.rows("hubs")).toEqual([]);
  });
});

describe("Suppressions idempotentes", () => {
  it.each([
    ["un palier", () => starActions.deleteStar(UNKNOWN_ID)],
    ["un domaine", () => domainActions.deleteDomain(UNKNOWN_ID)],
    ["un centre", () => hubActions.deleteHub(UNKNOWN_ID)],
  ])("supprimer %s déjà supprimé répond « fait » (double clic, autre onglet)", async (_label, act) => {
    // Act
    const result = await act();

    // Assert
    expect(result).toEqual({ ok: true });
  });

  it.each([
    ["un palier", () => starActions.deleteStar("abc"), "Ce palier n'est pas valide."],
    ["un domaine", () => domainActions.deleteDomain("abc"), "Ce domaine n'est pas valide."],
    ["un centre", () => hubActions.deleteHub("abc"), "Ce centre n'est pas valide."],
  ])("supprimer %s avec un identifiant invalide reste refusé", async (_label, act, error) => {
    // Act
    const result = await act();

    // Assert
    expect(result).toEqual({ ok: false, error });
  });
});
