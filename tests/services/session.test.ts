import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_CONFIGURED } from "../../lib/actions/types";
import { MIGRATION_MISSING } from "../../lib/services/result";
import {
  AUTH_UNAVAILABLE,
  issuedSessionId,
  requireUser,
  restrictToken,
  SCOPES_UNKNOWN,
  sessionScopes,
  tokenScopes,
  userFromToken,
} from "../../lib/services/session";
import type { SessionCheck } from "../../lib/supabase/server";
import { FakeDatabase, RLS_VIOLATION } from "../helpers/fake-supabase";
import { ALICE, BOB } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/session.ts is the door of every write: no Supabase client, or
 * no verified user, and nothing reaches the services. It also gives each
 * session its scopes (migration 0004). The Supabase helpers (cookies, token
 * check) are replaced here; they are not under test. The database is the
 * in-memory fake, which applies the policies of token_scopes.
 */

const supabaseServer = vi.hoisted(() => ({
  createClient: vi.fn<() => Promise<SupabaseClient | null>>(),
  createTokenClient: vi.fn<(token?: string) => SupabaseClient | null>(),
  verifySession: vi.fn<(client: SupabaseClient, token?: string) => Promise<SessionCheck>>(),
}));
vi.mock("@/lib/supabase/server", () => supabaseServer);

const SESSION = "00000000-0000-4000-8000-00000000005e";
const OTHER_SESSION = "00000000-0000-4000-8000-00000000005f";
const BOTH = ["sky:read", "sky:write"];

/** A JWT as Supabase issues it: only its payload matters to issuedSessionId. */
function jwt(payload: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "ES256", typ: "JWT" })}.${part(payload)}.signature`;
}

let db: FakeDatabase;
let client: SupabaseClient;

beforeEach(() => {
  vi.resetAllMocks();
  db = new FakeDatabase();
  client = db.as(ALICE, { sessionId: SESSION }).supabase;
});

describe("requireUser : utilisateur connecté sur le site (cookie)", () => {
  it("donne le client, l'utilisateur et tous les scopes d'une session du site", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: true, user: ALICE, sessionId: SESSION });

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({ ok: true, supabase: client, user: ALICE, scopes: BOTH });
    expect(supabaseServer.verifySession).toHaveBeenCalledWith(client);
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(null);

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
    expect(supabaseServer.verifySession).not.toHaveBeenCalled();
  });

  it("répond « non authentifié » quand la session a expiré", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: false, reason: "missing" });

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "Ta session a expiré : reconnecte-toi.",
    });
  });
});

describe("userFromToken : utilisateur de l'API (jeton Bearer)", () => {
  it("donne l'utilisateur à qui appartient un jeton valide, avec les scopes de sa session", async () => {
    // Arrange
    db.seed("token_scopes", [{ session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read"] }]);
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: true, user: ALICE, sessionId: SESSION });

    // Act
    const session = await userFromToken("jeton-valide");

    // Assert
    expect(session).toEqual({ ok: true, supabase: client, user: ALICE, scopes: ["sky:read"] });
    expect(supabaseServer.createTokenClient).toHaveBeenCalledWith("jeton-valide");
    expect(supabaseServer.verifySession).toHaveBeenCalledWith(client, "jeton-valide");
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(null);

    // Act
    const session = await userFromToken("jeton");

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
  });

  it("répond « non authentifié » pour un jeton invalide ou expiré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: false, reason: "invalid", rule: "claim:exp" });

    // Act
    const session = await userFromToken("jeton-expiré");

    // Assert
    expect(session).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "Ce jeton est invalide ou expiré.",
    });
  });

  it("répond « indisponible », pas « non authentifié », quand les clés de Supabase ne peuvent pas être lues", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: false, reason: "unavailable" });

    // Act
    const session = await userFromToken("jeton-valide");

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: AUTH_UNAVAILABLE });
    expect(db.log).toEqual([]);
  });

  it("refuse le jeton quand ses scopes ne peuvent pas être lus", async () => {
    // Arrange
    db.failNext("token_scopes", "select", { code: "08006", message: "connection failure" });
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.verifySession.mockResolvedValue({ ok: true, user: ALICE, sessionId: SESSION });

    // Act
    const session = await userFromToken("jeton-valide");

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: SCOPES_UNKNOWN });
  });
});

describe("sessionScopes : ce que la session peut faire", () => {
  it("donne les scopes enregistrés pour la session", async () => {
    // Arrange
    db.seed("token_scopes", [{ session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read"] }]);

    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: ["sky:read"] });
  });

  it("donne tous les scopes à une session sans enregistrement (session du site)", async () => {
    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: BOTH });
  });

  it("ignore l'enregistrement d'une autre session", async () => {
    // Arrange
    db.seed("token_scopes", [{ session_id: OTHER_SESSION, user_id: ALICE.id, scopes: ["sky:read"] }]);

    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: BOTH });
  });

  it("donne tous les scopes tant que la migration 0004 n'est pas exécutée", async () => {
    // Arrange: before the migration, no token can have been restricted.
    db.failNext("token_scopes", "select", { code: "PGRST205", message: "table not found" });

    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: BOTH });
  });

  it("refuse plutôt que deviner quand la base ne répond pas", async () => {
    // Arrange
    db.failNext("token_scopes", "select", { code: "08006", message: "connection failure" });

    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: false, kind: "unavailable", error: SCOPES_UNKNOWN });
  });

  it("donne tous les scopes à un jeton sans session_id, sans interroger la base", async () => {
    // Act
    const scopes = await sessionScopes(client, null);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: BOTH });
    expect(db.log).toEqual([]);
  });

  it("écarte un scope inconnu trouvé en base", async () => {
    // Arrange
    db.seed("token_scopes", [{ session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read", "admin"] }]);

    // Act
    const scopes = await sessionScopes(client, SESSION);

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: ["sky:read"] });
  });
});

describe("issuedSessionId : session d'un jeton que Supabase vient d'émettre", () => {
  it("lit la claim session_id", () => {
    expect(issuedSessionId(jwt({ sub: ALICE.id, session_id: SESSION }))).toBe(SESSION);
  });

  it("donne null pour un jeton sans session_id ou illisible", () => {
    expect(issuedSessionId(jwt({ sub: ALICE.id }))).toBeNull();
    expect(issuedSessionId("pas-un-jwt")).toBeNull();
    expect(issuedSessionId("a.!!!.c")).toBeNull();
  });
});

describe("restrictToken : limiter la session d'un jeton à ses scopes", () => {
  const token = jwt({ sub: ALICE.id, session_id: SESSION });

  it("enregistre les scopes pour la session du jeton, une seule fois", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const first = await restrictToken(token, ALICE.id, ["sky:read"]);
    const second = await restrictToken(token, ALICE.id, ["sky:read", "sky:write"]);

    // Assert
    expect(first).toEqual({ ok: true });
    expect(second).toMatchObject({ ok: false, kind: "conflict" });
    expect(supabaseServer.createTokenClient).toHaveBeenCalledWith(token);
    expect(db.rows("token_scopes")).toEqual([
      { session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read"] },
    ]);
  });

  it("ne peut pas enregistrer de scopes pour la session d'un autre", async () => {
    // Arrange: the database only lets a session write its own session_id.
    const other = jwt({ sub: ALICE.id, session_id: OTHER_SESSION });
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const result = await restrictToken(other, ALICE.id, ["sky:read"]);

    // Assert
    expect(result).toMatchObject({ ok: false });
    expect(db.writes()).toHaveLength(1);
    expect(db.rows("token_scopes")).toEqual([]);
  });

  it("ne peut pas enregistrer de scopes au nom d'un autre utilisateur", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const result = await restrictToken(token, BOB.id, ["sky:read"]);

    // Assert
    expect(result).toMatchObject({ ok: false });
    expect(db.rows("token_scopes")).toEqual([]);
  });

  it("répond « migration manquante » tant que la table n'existe pas", async () => {
    // Arrange
    db.failNext("token_scopes", "insert", { code: "PGRST205", message: "table not found" });
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const result = await restrictToken(token, ALICE.id, ["sky:read"]);

    // Assert
    expect(result).toEqual({ ok: false, kind: "unavailable", error: MIGRATION_MISSING });
  });

  it("refuse un jeton qui ne nomme pas sa session", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const result = await restrictToken(jwt({ sub: ALICE.id }), ALICE.id, ["sky:read"]);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "failed" });
    expect(db.writes()).toEqual([]);
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(null);

    // Act
    const result = await restrictToken(token, ALICE.id, ["sky:read"]);

    // Assert
    expect(result).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
  });
});

describe("tokenScopes : scopes d'un jeton renouvelé", () => {
  it("garde les scopes de la session du jeton", async () => {
    // Arrange
    db.seed("token_scopes", [{ session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read"] }]);
    supabaseServer.createTokenClient.mockReturnValue(client);

    // Act
    const scopes = await tokenScopes(jwt({ sub: ALICE.id, session_id: SESSION }));

    // Assert
    expect(scopes).toEqual({ ok: true, scopes: ["sky:read"] });
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(null);

    // Act
    const scopes = await tokenScopes("jeton");

    // Assert
    expect(scopes).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
  });
});

it("la base refuse qu'une session réécrive ses scopes (pas de mise à jour possible)", async () => {
  // Arrange
  db.seed("token_scopes", [{ session_id: SESSION, user_id: ALICE.id, scopes: ["sky:read"] }]);

  // Act: an upsert would be the way to widen the scope afterwards.
  const { error } = await client
    .from("token_scopes")
    .upsert({ session_id: SESSION, user_id: ALICE.id, scopes: BOTH });

  // Assert
  expect(error).toEqual(RLS_VIOLATION);
  expect(db.rows("token_scopes")[0].scopes).toEqual(["sky:read"]);
});
