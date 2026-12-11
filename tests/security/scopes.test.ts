import { describe, expect, it, vi } from "vitest";
import { formatScope, hasEveryScope, parseScope } from "../../lib/security/scopes";
import { deleteHub, saveHub } from "../../lib/services/hubs";
import { FakeDatabase } from "../helpers/fake-supabase";
import { ALICE, HUB_ALICE, hubRow } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * Scopes of the API (lib/security/scopes.ts): what a token request may ask
 * for, and what the database still refuses to a read-only session when the
 * API's own check is bypassed (Supabase called directly). The database is the
 * in-memory fake, which applies the policies of migration 0004.
 */

describe("parseScope : scopes demandés à l'émission d'un jeton", () => {
  it("donne tous les scopes quand le paramètre est absent ou vide", () => {
    expect(parseScope(undefined)).toEqual(["sky:read", "sky:write"]);
    expect(parseScope("")).toEqual(["sky:read", "sky:write"]);
    expect(parseScope("   ")).toEqual(["sky:read", "sky:write"]);
  });

  it("limite le jeton à la lecture avec sky:read", () => {
    expect(parseScope("sky:read")).toEqual(["sky:read"]);
  });

  it("ajoute sky:read à sky:write : écrire demande de lire", () => {
    expect(parseScope("sky:write")).toEqual(["sky:read", "sky:write"]);
  });

  it("accepte les scopes dans n'importe quel ordre, séparés par des espaces", () => {
    expect(parseScope("sky:write  sky:read")).toEqual(["sky:read", "sky:write"]);
  });

  it("refuse un scope inconnu, même à côté d'un scope connu", () => {
    expect(parseScope("admin")).toBeNull();
    expect(parseScope("sky:read admin")).toBeNull();
    expect(parseScope("SKY:READ")).toBeNull();
    expect(parseScope("sky:read,sky:write")).toBeNull();
  });
});

describe("formatScope et hasEveryScope", () => {
  it("écrit les scopes séparés par une espace, dans un ordre fixe", () => {
    expect(formatScope(["sky:write", "sky:read"])).toBe("sky:read sky:write");
    expect(formatScope(["sky:read"])).toBe("sky:read");
  });

  it("ne dit « tous les scopes » que si rien ne manque", () => {
    expect(hasEveryScope(["sky:read", "sky:write"])).toBe(true);
    expect(hasEveryScope(["sky:read"])).toBe(false);
  });
});

describe("la base refuse d'écrire à une session sky:read (migration 0004)", () => {
  function readOnly() {
    const db = new FakeDatabase().seed("hubs", [hubRow(HUB_ALICE, ALICE, { name: "Sport" })]);
    return { db, session: db.as(ALICE, { scopes: ["sky:read"] }) };
  }

  it("la laisse lire son ciel", async () => {
    // Arrange
    const { session } = readOnly();

    // Act
    const { data } = await session.supabase.from("hubs").select("id, name");

    // Assert
    expect(data).toEqual([{ id: HUB_ALICE, name: "Sport" }]);
  });

  it("refuse une création, sans rien écrire", async () => {
    // Arrange
    const { db, session } = readOnly();
    const before = db.rows("hubs");

    // Act
    const result = await saveHub(session, { id: crypto.randomUUID(), name: "Musique", position: 1 }, "create");

    // Assert
    expect(result.ok).toBe(false);
    expect(db.rows("hubs")).toEqual(before);
  });

  it("ne modifie ni ne supprime rien", async () => {
    // Arrange
    const { db, session } = readOnly();
    const before = db.rows("hubs");

    // Act
    const updated = await saveHub(session, { id: HUB_ALICE, name: "Renommé", position: 0 }, "update");
    const deleted = await deleteHub(session, HUB_ALICE);

    // Assert
    expect(updated).toMatchObject({ ok: false, kind: "not_found" });
    expect(deleted).toMatchObject({ ok: false, kind: "not_found" });
    expect(db.rows("hubs")).toEqual(before);
  });
});
