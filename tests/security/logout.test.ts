import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../lib/services/session";
import { FakeDatabase } from "../helpers/fake-supabase";
import { captureSecurityLog } from "../helpers/security-log";
import { ALICE } from "../helpers/sky-fixtures";

/*
 * POST /api/v1/auth/logout closes the Supabase session of the caller
 * (lib/services/logout.ts): its refresh token stops working. A JWT cannot be
 * withdrawn, so the access token itself lives on until its exp, one hour at
 * most (tests/security/jwt.test.ts). Supabase Auth is the in-memory fake: it
 * records each sign-out, with its token and its scope.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const session = vi.hoisted(() => ({
  requireUser: vi.fn<() => Promise<Session>>(),
  userFromToken: vi.fn<(token: string) => Promise<Session>>(),
}));
vi.mock("@/lib/services/session", () => session);

const { closeSession } = await import("../../lib/services/logout");
const logoutRoute = await import("../../app/api/v1/auth/logout/route");

const TOKEN = "jeton.d.alice";
const noParams = { params: Promise.resolve({}) };

function logout(headers: Record<string, string>) {
  return logoutRoute.POST(
    new NextRequest("http://localhost/api/v1/auth/logout", { method: "POST", headers: { host: "localhost", ...headers } }),
    noParams,
  );
}

let db: FakeDatabase;
let securityLog: ReturnType<typeof captureSecurityLog>;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  securityLog = captureSecurityLog();
  db = new FakeDatabase();
  session.userFromToken.mockImplementation(async () => ({ ok: true, ...db.as(ALICE) }));
  session.requireUser.mockImplementation(async () => ({ ok: true, ...db.as(ALICE) }));
});

describe("closeSession", () => {
  it("ferme la session du jeton, et elle seule (scope « local »)", async () => {
    // Act
    const closed = await closeSession(db.as(ALICE), TOKEN);

    // Assert
    expect(closed).toEqual({ ok: true });
    expect(db.signOuts).toEqual([{ userId: ALICE.id, token: TOKEN, scope: "local" }]);
  });

  it("sans jeton, ferme la session du cookie du site", async () => {
    // Act
    const closed = await closeSession(db.as(ALICE), null);

    // Assert
    expect(closed).toEqual({ ok: true });
    expect(db.signOuts).toEqual([{ userId: ALICE.id, token: null, scope: "local" }]);
  });

  it.each([401, 403, 404])("considère comme fermée une session que Supabase ne connaît plus (%i)", async (status) => {
    // Arrange
    db.failNextSignOut({ status, message: "Session not found" });

    // Act
    const closed = await closeSession(db.as(ALICE), TOKEN);

    // Assert
    expect(closed).toEqual({ ok: true });
  });

  it("répond « indisponible » quand Supabase Auth ne répond pas", async () => {
    // Arrange
    db.failNextSignOut({ status: 500, message: "Internal error" });

    // Act
    const closed = await closeSession(db.as(ALICE), TOKEN);

    // Assert
    expect(closed).toMatchObject({ ok: false, kind: "unavailable" });
  });
});

describe("POST /api/v1/auth/logout", () => {
  it("ferme la session du jeton, répond 204 et l'écrit au journal", async () => {
    // Act
    const response = await logout({ authorization: `Bearer ${TOKEN}` });

    // Assert
    expect(response.status).toBe(204);
    expect(session.userFromToken).toHaveBeenCalledWith(TOKEN);
    expect(db.signOuts).toEqual([{ userId: ALICE.id, token: TOKEN, scope: "local" }]);
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.logout", level: "info", userId: ALICE.id, via: "token" }),
    ]);
    expect(securityLog.lines().join(" ")).not.toContain(TOKEN);
  });

  it("accepte un jeton sky:read : toute session peut se fermer", async () => {
    // Arrange
    session.userFromToken.mockImplementation(async () => ({ ok: true, ...db.as(ALICE, { scopes: ["sky:read"] }) }));

    // Act
    const response = await logout({ authorization: `Bearer ${TOKEN}` });

    // Assert
    expect(response.status).toBe(204);
    expect(db.signOuts).toHaveLength(1);
  });

  it("ferme la session du site quand la demande vient du site, avec son cookie", async () => {
    // Act
    const response = await logout({ origin: "http://localhost" });

    // Assert
    expect(response.status).toBe(204);
    expect(db.signOuts).toEqual([{ userId: ALICE.id, token: null, scope: "local" }]);
  });

  it("refuse 403 une demande venue d'un autre site avec le cookie", async () => {
    // Act
    const response = await logout({ origin: "https://evil.example" });

    // Assert
    expect(response.status).toBe(403);
    expect(session.requireUser).not.toHaveBeenCalled();
    expect(db.signOuts).toEqual([]);
  });

  it("refuse 401 un jeton invalide, sans rien fermer", async () => {
    // Arrange
    session.userFromToken.mockResolvedValue({ ok: false, kind: "unauthenticated", error: "Ce jeton est invalide ou expiré." });

    // Act
    const response = await logout({ authorization: "Bearer jeton-invalide" });

    // Assert
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toMatch(/^Bearer /);
    expect(db.signOuts).toEqual([]);
  });

  it("répond 503 quand la session n'a pas pu être fermée, sans l'écrire au journal comme fermée", async () => {
    // Arrange
    db.failNextSignOut({ status: 502, message: "Bad gateway" });

    // Act
    const response = await logout({ authorization: `Bearer ${TOKEN}` });

    // Assert
    expect(response.status).toBe(503);
    expect(securityLog.events().map((entry) => entry.event)).not.toContain("auth.logout");
  });
});
