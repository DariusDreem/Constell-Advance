import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountUser } from "../lib/constellation/types";
import { loadConstellation, loadSky } from "../lib/data";
import { DEMO_DOMAINS, DEMO_HUBS, DEMO_STARS } from "../lib/demo";
import { FakeDatabase } from "./helpers/fake-supabase";
import {
  ALICE,
  BOB,
  DOMAIN_BOB,
  DOMAIN_CREATIF,
  DOMAIN_SPORT,
  domainRow,
  HUB_ALICE,
  hubRow,
  linkRow,
  STAR_10KM,
  STAR_5KM,
  STAR_BOB,
  STAR_SEMI,
  starRow,
} from "./helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

const nextServer = vi.hoisted(() => ({ connection: vi.fn(async () => {}) }));
vi.mock("next/server", () => nextServer);

const supabaseServer = vi.hoisted(() => ({
  createClient: vi.fn<() => Promise<SupabaseClient | null>>(),
  getSessionUser: vi.fn<(client: SupabaseClient) => Promise<AccountUser | null>>(),
}));
vi.mock("@/lib/supabase/server", () => supabaseServer);

/*
 * lib/data.ts reads the sky, for the site and the API alike. Visitors get the
 * demo sky; signed-in users get theirs, from the in-memory database here.
 * Each migration adds a feature: the sky must still load without it.
 */

const LOAD_ERROR =
  "Impossible de charger ton ciel. Vérifie que la migration SQL a bien été exécutée dans Supabase.";

let db: FakeDatabase;

beforeEach(() => {
  vi.clearAllMocks();
  db = new FakeDatabase()
    .seed("hubs", [
      hubRow(HUB_ALICE, ALICE, { name: "Vie pro", position: 0, x: 120, y: -40 }),
      hubRow("40000000-0000-4000-8000-0000000000b1", BOB),
    ])
    .seed("domains", [
      domainRow(DOMAIN_CREATIF, ALICE, { name: "Créatif", position: 1, hub_id: HUB_ALICE }),
      domainRow(DOMAIN_SPORT, ALICE, { name: "Sportif", position: 0, hub_id: null }),
      domainRow(DOMAIN_BOB, BOB),
    ])
    .seed("stars", [
      { ...starRow(STAR_10KM, ALICE), created_at: "2026-02-01T00:00:00+00:00" },
      {
        ...starRow(STAR_5KM, ALICE),
        achieved_at: "2026-12-08T10:00:00+00:00",
        created_at: "2026-01-01T00:00:00+00:00",
      },
      { ...starRow(STAR_SEMI, ALICE), created_at: "2026-03-01T00:00:00+00:00" },
      starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB }),
    ])
    .seed("star_prerequisites", [
      linkRow(STAR_10KM, STAR_5KM, ALICE),
      linkRow(STAR_SEMI, STAR_5KM, ALICE),
      linkRow(STAR_SEMI, STAR_10KM, ALICE),
    ])
    .seed("sky_settings", [{ user_id: ALICE.id, main_x: 0, main_y: 50 }]);
});

function load() {
  return loadSky(db.as(ALICE).supabase, ALICE);
}

describe("loadSky : lecture du ciel d'un utilisateur", () => {
  it("transforme les lignes de la base en objets de l'application", async () => {
    // Act
    const sky = await load();

    // Assert
    expect(sky).toMatchObject({
      mode: "live",
      user: ALICE,
      hubsEnabled: true,
      positionsEnabled: true,
      mainPosition: { x: 0, y: 50 },
      loadError: null,
    });
    expect(sky.hubs).toEqual([{ id: HUB_ALICE, name: "Vie pro", position: 0, x: 120, y: -40 }]);
    expect(sky.domains[0]).toEqual({
      id: DOMAIN_SPORT,
      name: "Sportif",
      color: "#7dd3fc",
      position: 0,
      hubId: null,
    });
    expect(sky.stars[0]).toEqual({
      id: STAR_5KM,
      domainId: DOMAIN_SPORT,
      secondaryDomainId: null,
      title: STAR_5KM,
      description: "",
      tier: "minor",
      achievedAt: "2026-12-08T10:00:00.000Z",
      currentValue: null,
      targetValue: null,
      unit: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      prerequisiteIds: [],
    });
  });

  it("ne renvoie que le ciel de l'utilisateur, jamais celui d'un autre", async () => {
    // Act
    const sky = await load();

    // Assert
    expect(sky.hubs.map((hub) => hub.id)).toEqual([HUB_ALICE]);
    expect(sky.domains.map((domain) => domain.id)).not.toContain(DOMAIN_BOB);
    expect(sky.stars.map((star) => star.id)).not.toContain(STAR_BOB);
  });

  it("range les domaines par position et les paliers par date de création", async () => {
    // Act
    const sky = await load();

    // Assert
    expect(sky.domains.map((domain) => domain.id)).toEqual([DOMAIN_SPORT, DOMAIN_CREATIF]);
    expect(sky.stars.map((star) => star.id)).toEqual([STAR_5KM, STAR_10KM, STAR_SEMI]);
  });

  it("rattache à chaque palier la liste de ses prérequis", async () => {
    // Act
    const sky = await load();

    // Assert
    const prerequisites = new Map(sky.stars.map((star) => [star.id, star.prerequisiteIds]));
    expect(prerequisites.get(STAR_5KM)).toEqual([]);
    expect(prerequisites.get(STAR_10KM)).toEqual([STAR_5KM]);
    expect(prerequisites.get(STAR_SEMI)).toEqual([STAR_5KM, STAR_10KM]);
  });

  it("laisse le centre principal se ranger seul quand il n'a jamais été déplacé", async () => {
    // Arrange
    const empty = new FakeDatabase();

    // Act
    const sky = await loadSky(empty.as(ALICE).supabase, ALICE);

    // Assert
    expect(sky).toMatchObject({ mainPosition: null, hubs: [], domains: [], stars: [] });
  });

  it("ignore une position du centre principal incomplète", async () => {
    // Arrange
    const partial = new FakeDatabase().seed("sky_settings", [
      { user_id: ALICE.id, main_x: 10, main_y: null },
    ]);

    // Act
    const sky = await loadSky(partial.as(ALICE).supabase, ALICE);

    // Assert
    expect(sky.mainPosition).toBeNull();
  });
});

describe("loadSky : migrations absentes", () => {
  it("fonctionne sans la migration 0003 : centres non déplaçables", async () => {
    // Arrange: no x / y columns on hubs, no sky_settings table.
    db.failNext("hubs", "select", { code: "42703", message: "column hubs.x does not exist" });
    db.failNext("sky_settings", "select", { code: "42P01", message: "relation does not exist" });

    // Act
    const sky = await load();

    // Assert
    expect(sky).toMatchObject({
      hubsEnabled: true,
      positionsEnabled: false,
      mainPosition: null,
      loadError: null,
    });
    expect(sky.hubs).toHaveLength(1);
    const hubReads = db.log.filter((query) => query.table === "hubs");
    expect(hubReads.map((query) => query.columns)).toEqual([
      ["id", "name", "position", "x", "y"],
      ["id", "name", "position"],
    ]);
  });

  it("fonctionne sans la migration 0002 : pas de centres, domaines lus sans leur centre", async () => {
    // Arrange: no hubs table at all.
    const missing = { code: "PGRST205", message: "Could not find the table 'public.hubs'" };
    db.failNext("hubs", "select", missing).failNext("hubs", "select", missing);
    db.failNext("sky_settings", "select", missing);

    // Act
    const sky = await load();

    // Assert
    expect(sky).toMatchObject({ hubsEnabled: false, positionsEnabled: false, hubs: [] });
    expect(sky.domains.every((domain) => domain.hubId === null)).toBe(true);
    const domainRead = db.log.find((query) => query.table === "domains");
    expect(domainRead?.columns).toEqual(["id", "name", "color", "position"]);
  });

  it.each(["domains", "stars", "star_prerequisites"] as const)(
    "signale une erreur de chargement si la lecture de la table %s échoue",
    async (table) => {
      // Arrange
      db.failNext(table, "select", { message: "connexion perdue" });

      // Act
      const sky = await load();

      // Assert
      expect(sky).toMatchObject({
        mode: "live",
        user: ALICE,
        hubs: [],
        domains: [],
        stars: [],
        mainPosition: null,
        loadError: LOAD_ERROR,
      });
    },
  );
});

describe("loadConstellation : ciel du site", () => {
  it("montre le ciel de démonstration quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(null);

    // Act
    const sky = await loadConstellation();

    // Assert
    expect(sky).toEqual({
      mode: "demo",
      user: null,
      hubs: DEMO_HUBS,
      hubsEnabled: true,
      positionsEnabled: true,
      mainPosition: null,
      domains: DEMO_DOMAINS,
      stars: DEMO_STARS,
      loadError: null,
    });
  });

  it("montre le ciel de démonstration à un visiteur non connecté", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(db.as(ALICE).supabase);
    supabaseServer.getSessionUser.mockResolvedValue(null);

    // Act
    const sky = await loadConstellation();

    // Assert
    expect(sky.mode).toBe("demo");
    expect(db.log).toEqual([]);
  });

  it("montre son propre ciel à l'utilisateur connecté", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(db.as(ALICE).supabase);
    supabaseServer.getSessionUser.mockResolvedValue(ALICE);

    // Act
    const sky = await loadConstellation();

    // Assert
    expect(sky).toMatchObject({ mode: "live", user: ALICE });
    expect(sky.stars).toHaveLength(3);
  });

  it("attend la requête avant de créer le client Supabase (pas de pré-rendu)", async () => {
    // Arrange
    const order: string[] = [];
    nextServer.connection.mockImplementation(async () => {
      order.push("connection");
    });
    supabaseServer.createClient.mockImplementation(async () => {
      order.push("createClient");
      return null;
    });

    // Act
    await loadConstellation();

    // Assert
    expect(order).toEqual(["connection", "createClient"]);
  });
});
