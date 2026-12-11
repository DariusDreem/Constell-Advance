import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSky } from "../../lib/data";
import { arrangeDomains, deleteDomain, saveDomain } from "../../lib/services/domains";
import { deleteHub, placeHubs, resetHubPlacement, saveHub } from "../../lib/services/hubs";
import type { Done } from "../../lib/services/result";
import type { SignedIn } from "../../lib/services/session";
import { deleteStar, saveStar } from "../../lib/services/stars";
import { FakeDatabase } from "../helpers/fake-supabase";
import {
  ALICE,
  BOB,
  DOMAIN_BOB,
  DOMAIN_SPORT,
  domainRow,
  HUB_ALICE,
  HUB_BOB,
  hubRow,
  linkRow,
  STAR_5KM,
  STAR_BOB,
  STAR_NEW,
  starInput,
  starRow,
} from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), getSessionUser: vi.fn() }));

/*
 * Ownership is checked by the server twice: row level security in the
 * database, and a `user_id` filter in every query of lib/data.ts and
 * lib/services. Here the policies are turned off, as if dropped by mistake:
 * Alice must still neither see nor change anything of Bob's sky.
 */

const STAR_BOB_2 = "50000000-0000-4000-8000-0000000000b2";

let db: FakeDatabase;
let alice: SignedIn;

beforeEach(() => {
  db = new FakeDatabase()
    .seed("hubs", [hubRow(HUB_ALICE, ALICE), hubRow(HUB_BOB, BOB, { name: "À Bob", x: 5, y: 5 })])
    .seed("sky_settings", [
      { user_id: ALICE.id, main_x: 1, main_y: 1 },
      { user_id: BOB.id, main_x: 3, main_y: 3 },
    ])
    .seed("domains", [
      domainRow(DOMAIN_SPORT, ALICE, { hub_id: HUB_ALICE }),
      domainRow(DOMAIN_BOB, BOB, { name: "À Bob", hub_id: HUB_BOB }),
    ])
    .seed("stars", [
      starRow(STAR_5KM, ALICE),
      starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB }),
      starRow(STAR_BOB_2, BOB, { domainId: DOMAIN_BOB }),
    ])
    .seed("star_prerequisites", [linkRow(STAR_BOB_2, STAR_BOB, BOB)]);
  alice = db.as(ALICE, { rowLevelSecurity: false });
});

/** Bob's rows, to compare before and after. */
function bobsSky() {
  return (["hubs", "sky_settings", "domains", "stars", "star_prerequisites"] as const).map((table) =>
    db.rows(table).filter((row) => row.user_id === BOB.id),
  );
}

describe("sans row level security, le serveur vérifie encore la propriété", () => {
  it("la lecture du ciel ne renvoie que celui de l'utilisateur", async () => {
    // Act
    const sky = await loadSky(alice.supabase, ALICE);

    // Assert
    expect(sky.hubs.map((hub) => hub.id)).toEqual([HUB_ALICE]);
    expect(sky.domains.map((domain) => domain.id)).toEqual([DOMAIN_SPORT]);
    expect(sky.stars.map((star) => star.id)).toEqual([STAR_5KM]);
    expect(sky.mainPosition).toEqual({ x: 1, y: 1 });
    expect(sky.positionsEnabled).toBe(true);
  });

  it.each<[string, (session: SignedIn) => Promise<Done>]>([
    ["renommer son centre", (s) => saveHub(s, { id: HUB_BOB, name: "Volé", position: 0 }, "update")],
    ["supprimer son centre", (s) => deleteHub(s, HUB_BOB)],
    ["placer son centre", (s) => placeHubs(s, [{ hubId: HUB_BOB, x: 0, y: 0 }])],
    ["modifier son domaine", (s) => saveDomain(s, { id: DOMAIN_BOB, name: "Volé", color: "#7dd3fc", position: 0 }, "update")],
    ["supprimer son domaine", (s) => deleteDomain(s, DOMAIN_BOB)],
    ["réordonner son domaine", (s) => arrangeDomains(s, [{ id: DOMAIN_BOB, position: 9 }])],
    ["modifier son palier", (s) => saveStar(s, starInput(STAR_BOB, { title: "Volé" }), "update")],
    ["supprimer son palier", (s) => deleteStar(s, STAR_BOB)],
  ])("refuse de %s à un autre utilisateur (404) sans rien changer", async (_label, act) => {
    // Arrange
    const before = bobsSky();

    // Act
    const result = await act(alice);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "not_found" });
    expect(bobsSky()).toEqual(before);
  });

  it("refuse un palier d'un autre utilisateur comme prérequis", async () => {
    // Act
    const result = await saveStar(alice, starInput(STAR_5KM, { prerequisiteIds: [STAR_BOB] }), "update");

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "invalid", error: "Un des prérequis n'existe plus." });
    expect(db.rows("star_prerequisites")).toEqual([linkRow(STAR_BOB_2, STAR_BOB, BOB)]);
  });

  it("revenir au rangement automatique n'efface que les positions de l'utilisateur", async () => {
    // Arrange
    const before = bobsSky();

    // Act
    const result = await resetHubPlacement(alice);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(bobsSky()).toEqual(before);
  });

  it("chaque requête envoyée par les services nomme l'utilisateur", async () => {
    // Act: every path that reads or writes the sky, once.
    await loadSky(alice.supabase, ALICE);
    await saveHub(alice, { id: HUB_ALICE, name: "Sport", position: 1 }, "update");
    await placeHubs(alice, [{ hubId: HUB_ALICE, x: 1, y: 1 }, { hubId: "main", x: 0, y: 0 }]);
    await resetHubPlacement(alice);
    await saveDomain(alice, { id: DOMAIN_SPORT, name: "Sportif", color: "#7dd3fc", position: 0 }, "update");
    await arrangeDomains(alice, [{ id: DOMAIN_SPORT, position: 2, hubId: HUB_ALICE }]);
    await saveStar(alice, starInput(STAR_NEW, { prerequisiteIds: [STAR_5KM] }), "create");
    await saveStar(alice, starInput(STAR_NEW, { prerequisiteIds: [] }), "update");
    await deleteStar(alice, STAR_NEW);
    await deleteDomain(alice, DOMAIN_SPORT);
    await deleteHub(alice, HUB_ALICE);

    // Assert: a read, an update or a delete filters on user_id; a write carries it.
    expect(new Set(db.log.map((query) => `${query.table}.${query.operation}`))).toEqual(
      new Set([
        "hubs.select", "sky_settings.select", "stars.select", "star_prerequisites.select",
        "domains.select", "hubs.update", "sky_settings.upsert", "sky_settings.delete",
        "domains.update", "stars.insert", "star_prerequisites.insert", "stars.update",
        "star_prerequisites.delete", "stars.delete", "domains.delete", "hubs.delete",
      ]),
    );
    for (const query of db.log) {
      const label = `${query.table}.${query.operation}`;
      if (query.operation === "insert" || query.operation === "upsert") {
        const rows = Array.isArray(query.payload) ? query.payload : [query.payload];
        expect(rows.map((row) => row?.user_id), label).toEqual(rows.map(() => ALICE.id));
      } else {
        expect(query.filters, label).toContainEqual({ kind: "eq", column: "user_id", value: ALICE.id });
      }
    }
  });
});
