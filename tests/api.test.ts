import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Star } from "../lib/constellation/types";
import type { ConstellationData } from "../lib/data";
import { MIGRATION_MISSING } from "../lib/services/result";
import type { Session } from "../lib/services/session";
import { captureSecurityLog } from "./helpers/security-log";

/*
 * The routes are called like Next.js calls them, with the database replaced by
 * an in-memory sky: these tests cover the HTTP side (auth, statuses, bodies).
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  // Outside Next.js there is no request scope to wait for.
  connection: async () => {},
}));

const session = vi.hoisted(() => ({
  requireUser: vi.fn<() => Promise<Session>>(),
  userFromToken: vi.fn<(token: string) => Promise<Session>>(),
  restrictToken: vi.fn(),
  tokenScopes: vi.fn(),
}));
vi.mock("@/lib/services/session", () => session);

const sky = vi.hoisted(() => ({ stars: [] as Star[] }));
vi.mock("@/lib/data", () => ({
  loadSky: async (): Promise<ConstellationData> => ({
    mode: "live",
    user: { id: "user-1", email: "a@example.com" },
    hubs: [],
    hubsEnabled: true,
    positionsEnabled: true,
    mainPosition: null,
    domains: [],
    stars: sky.stars,
    loadError: null,
  }),
}));

const stars = vi.hoisted(() => ({ saveStar: vi.fn(), deleteStar: vi.fn() }));
vi.mock("@/lib/services/stars", () => stars);

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  refreshSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createTokenClient: () => ({ auth }) }));

const starsRoute = await import("../app/api/v1/stars/route");
const starRoute = await import("../app/api/v1/stars/[id]/route");
const tokenRoute = await import("../app/api/v1/auth/token/route");
const fallbackRoute = await import("../app/api/v1/[...path]/route");

const DOMAIN = "00000000-0000-4000-8000-0000000000d1";
const STAR = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const signedIn: Session = {
  ok: true,
  supabase: {} as never,
  user: { id: "user-1", email: "a@example.com" },
  scopes: ["sky:read", "sky:write"],
};

function star(id: string, extra: Partial<Star> = {}): Star {
  return {
    id,
    domainId: DOMAIN,
    secondaryDomainId: null,
    title: id,
    description: "",
    tier: "minor",
    achievedAt: null,
    currentValue: null,
    targetValue: null,
    unit: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    prerequisiteIds: [],
    ...extra,
  };
}

function request(
  url: string,
  { method = "GET", body, headers = {} }: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const isText = typeof body === "string";
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: {
      host: "localhost",
      ...(body !== undefined && !isText ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isText ? body : JSON.stringify(body),
  });
}

const noParams = { params: Promise.resolve({}) };
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

let securityLog: ReturnType<typeof captureSecurityLog>;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  securityLog = captureSecurityLog();
  sky.stars = [star(STAR, { achievedAt: "2026-02-01T00:00:00.000Z" }), star(OTHER, { prerequisiteIds: [STAR] })];
  session.requireUser.mockResolvedValue(signedIn);
  session.userFromToken.mockResolvedValue(signedIn);
  session.restrictToken.mockResolvedValue({ ok: true });
  session.tokenScopes.mockResolvedValue({ ok: true, scopes: ["sky:read", "sky:write"] });
  auth.signOut.mockResolvedValue({ error: null });
  stars.saveStar.mockImplementation(async (_session, input: Star) => {
    sky.stars = [...sky.stars.filter((s) => s.id !== input.id), star(input.id, input)];
    return { ok: true };
  });
  stars.deleteStar.mockResolvedValue({ ok: true });
});

describe("authentication", () => {
  it("answers 401 in the problem format without a session", async () => {
    session.requireUser.mockResolvedValue({
      ok: false,
      kind: "unauthenticated",
      error: "Ta session a expiré : reconnecte-toi.",
    });
    const response = await starsRoute.GET(request("/api/v1/stars"), noParams);
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    expect(await response.json()).toMatchObject({ status: 401, code: "unauthenticated" });
  });

  it("uses the bearer token instead of the cookie when one is sent", async () => {
    const response = await starsRoute.GET(
      request("/api/v1/stars", { headers: { authorization: "Bearer abc.def.ghi" } }),
      noParams,
    );
    expect(response.status).toBe(200);
    expect(session.userFromToken).toHaveBeenCalledWith("abc.def.ghi");
    expect(session.requireUser).not.toHaveBeenCalled();
  });

  it("refuses an Authorization header that is not a bearer token", async () => {
    const response = await starsRoute.GET(
      request("/api/v1/stars", { headers: { authorization: "Basic dXNlcjpwYXNz" } }),
      noParams,
    );
    expect(response.status).toBe(401);
    expect(session.userFromToken).not.toHaveBeenCalled();
  });

  it("refuses a write sent with the cookie from another site", async () => {
    const response = await starsRoute.POST(
      request("/api/v1/stars", {
        method: "POST",
        body: { title: "x" },
        headers: { origin: "https://evil.example" },
      }),
      noParams,
    );
    expect(response.status).toBe(403);
    expect(session.requireUser).not.toHaveBeenCalled();
    expect(stars.saveStar).not.toHaveBeenCalled();
  });

  it("accepts a write from the site itself", async () => {
    const response = await starsRoute.POST(
      request("/api/v1/stars", {
        method: "POST",
        body: { title: "x" },
        headers: { origin: "http://localhost" },
      }),
      noParams,
    );
    expect(response.status).toBe(201);
  });
});

describe("stars", () => {
  it("lists the stars with their status, and filters them", async () => {
    const all = await (await starsRoute.GET(request("/api/v1/stars"), noParams)).json();
    expect(all.map((s: { status: string }) => s.status)).toEqual(["achieved", "available"]);

    const filtered = await starsRoute.GET(request("/api/v1/stars?status=achieved"), noParams);
    expect((await filtered.json()).map((s: Star) => s.id)).toEqual([STAR]);

    const invalid = await starsRoute.GET(request("/api/v1/stars?status=done"), noParams);
    expect(invalid.status).toBe(400);
  });

  it("creates a star: 201, Location, server-made id and date", async () => {
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { title: "Nouveau", domainId: DOMAIN } }),
      noParams,
    );
    expect(response.status).toBe(201);
    const [, input, mode] = stars.saveStar.mock.calls[0];
    expect(mode).toBe("create");
    expect(input.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Date.parse(input.createdAt)).not.toBeNaN();
    expect(response.headers.get("location")).toBe(`/api/v1/stars/${input.id}`);
    expect(await response.json()).toMatchObject({ id: input.id, title: "Nouveau", status: "available" });
  });

  it("turns a refused business rule into a 409", async () => {
    stars.saveStar.mockResolvedValue({
      ok: false,
      kind: "conflict",
      error: "Ce palier est verrouillé : atteins d'abord ses prérequis.",
    });
    const response = await starRoute.PUT(
      request(`/api/v1/stars/${OTHER}`, { method: "PUT", body: { achievedAt: "2026-03-01T00:00:00Z" } }),
      withId(OTHER),
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "conflict",
      detail: "Ce palier est verrouillé : atteins d'abord ses prérequis.",
    });
  });

  it("returns the fields refused by validation", async () => {
    stars.saveStar.mockResolvedValue({
      ok: false,
      kind: "invalid",
      error: "Ce palier n'est pas valide.",
      issues: [{ path: "title", message: "Donne un titre au palier." }],
    });
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { title: "" } }),
      noParams,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).errors).toEqual([
      { path: "title", message: "Donne un titre au palier." },
    ]);
  });

  it("updates the star named in the path, whatever the body says", async () => {
    const response = await starRoute.PUT(
      request(`/api/v1/stars/${OTHER}`, { method: "PUT", body: { id: STAR, title: "Renommé" } }),
      withId(OTHER),
    );
    expect(response.status).toBe(200);
    const [, input, mode] = stars.saveStar.mock.calls[0];
    expect(mode).toBe("update");
    expect(input.id).toBe(OTHER);
    expect((await response.json()).title).toBe("Renommé");
  });

  it("refuses a malformed id before touching the data", async () => {
    const response = await starRoute.PUT(
      request("/api/v1/stars/42", { method: "PUT", body: {} }),
      withId("42"),
    );
    expect(response.status).toBe(400);
    expect(stars.saveStar).not.toHaveBeenCalled();
  });

  it("answers 404 for a star that does not exist", async () => {
    const missing = "00000000-0000-4000-8000-0000000000ff";
    expect((await starRoute.GET(request(`/api/v1/stars/${missing}`), withId(missing))).status).toBe(404);
    stars.deleteStar.mockResolvedValue({ ok: false, kind: "not_found", error: "Ce palier n'existe pas." });
    const deleted = await starRoute.DELETE(
      request(`/api/v1/stars/${missing}`, { method: "DELETE" }),
      withId(missing),
    );
    expect(deleted.status).toBe(404);
  });

  it("deletes with 204 and no body", async () => {
    const response = await starRoute.DELETE(
      request(`/api/v1/stars/${STAR}`, { method: "DELETE" }),
      withId(STAR),
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });
});

describe("request bodies", () => {
  it("only reads JSON", async () => {
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: "title=x", headers: { "content-type": "text/plain" } }),
      noParams,
    );
    expect(response.status).toBe(415);
  });

  it("refuses broken JSON, and JSON that is not an object", async () => {
    const broken = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: "{", headers: { "content-type": "application/json" } }),
      noParams,
    );
    expect(broken.status).toBe(400);
    const list = await starsRoute.POST(request("/api/v1/stars", { method: "POST", body: [1] }), noParams);
    expect(list.status).toBe(400);
  });

  it("refuses bodies larger than the limit", async () => {
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { description: "x".repeat(70_000) } }),
      noParams,
    );
    expect(response.status).toBe(413);
    expect(stars.saveStar).not.toHaveBeenCalled();
  });

  it("hides an unexpected error behind a 500 problem", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    stars.saveStar.mockRejectedValue(new Error("boom"));
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: {} }),
      noParams,
    );
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("boom");
    log.mockRestore();
  });
});

describe("token endpoint", () => {
  const tokens = {
    data: {
      session: {
        access_token: "access",
        refresh_token: "refresh",
        expires_in: 3600,
        user: { id: "user-1", email: "a@example.com" },
      },
    },
    error: null,
  };

  it("issues tokens for an email and a password sent as a form", async () => {
    auth.signInWithPassword.mockResolvedValue(tokens);
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: "grant_type=password&username=a%40example.com&password=secret-123",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      }),
      noParams,
    );
    expect(response.status).toBe(200);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "a@example.com",
      password: "secret-123",
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      access_token: "access",
      token_type: "bearer",
      refresh_token: "refresh",
    });
  });

  it("renews the tokens with a refresh token sent as JSON", async () => {
    auth.refreshSession.mockResolvedValue(tokens);
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: { grant_type: "refresh_token", refresh_token: "refresh" },
      }),
      noParams,
    );
    expect(response.status).toBe(200);
    expect(auth.refreshSession).toHaveBeenCalledWith({ refresh_token: "refresh" });
  });

  it("refuses a password longer than the 72 bytes bcrypt reads, before asking Supabase", async () => {
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: { grant_type: "password", username: "a@example.com", password: "é".repeat(37) },
      }),
      noParams,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("answers with OAuth errors", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { status: 400, code: "invalid_credentials" },
    });
    const refused = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: { grant_type: "password", username: "a@example.com", password: "wrong-pass" },
      }),
      noParams,
    );
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: "invalid_grant" });

    const unknown = await tokenRoute.POST(
      request("/api/v1/auth/token", { method: "POST", body: { grant_type: "client_credentials" } }),
      noParams,
    );
    expect(await unknown.json()).toMatchObject({ error: "unsupported_grant_type" });
  });
});

describe("scopes", () => {
  const readOnly: Session = { ...signedIn, scopes: ["sky:read"] } as Session;
  const bearer = { authorization: "Bearer read-only-token" };
  const tokens = {
    data: {
      session: {
        access_token: "access",
        refresh_token: "refresh",
        expires_in: 3600,
        user: { id: "user-1", email: "a@example.com" },
      },
    },
    error: null,
  };

  function tokenRequest(body: Record<string, string>) {
    return tokenRoute.POST(request("/api/v1/auth/token", { method: "POST", body }), noParams);
  }

  it("lets a sky:read token read", async () => {
    session.userFromToken.mockResolvedValue(readOnly);
    const response = await starsRoute.GET(request("/api/v1/stars", { headers: bearer }), noParams);
    expect(response.status).toBe(200);
  });

  it("refuses every write of a sky:read token with 403 insufficient_scope", async () => {
    session.userFromToken.mockResolvedValue(readOnly);
    const created = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { title: "x" }, headers: bearer }),
      noParams,
    );
    const updated = await starRoute.PUT(
      request(`/api/v1/stars/${STAR}`, { method: "PUT", body: { title: "x" }, headers: bearer }),
      withId(STAR),
    );
    const deleted = await starRoute.DELETE(
      request(`/api/v1/stars/${STAR}`, { method: "DELETE", headers: bearer }),
      withId(STAR),
    );

    for (const response of [created, updated, deleted]) {
      expect(response.status).toBe(403);
      expect(response.headers.get("content-type")).toBe("application/problem+json");
      expect(response.headers.get("www-authenticate")).toBe(
        'Bearer realm="constellation", error="insufficient_scope", scope="sky:write"',
      );
      expect(await response.json()).toMatchObject({ status: 403, code: "insufficient_scope" });
    }
    expect(stars.saveStar).not.toHaveBeenCalled();
    expect(stars.deleteStar).not.toHaveBeenCalled();
  });

  it("checks the scope before reading the body", async () => {
    session.userFromToken.mockResolvedValue(readOnly);
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: "{broken", headers: { ...bearer, "content-type": "application/json" } }),
      noParams,
    );
    expect(response.status).toBe(403);
  });

  it("logs a refused scope with the user and the scopes, never the token", async () => {
    session.userFromToken.mockResolvedValue(readOnly);
    await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { title: "x" }, headers: bearer }),
      noParams,
    );
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        level: "warn",
        event: "api.scope_refused",
        method: "POST",
        path: "/api/v1/stars",
        userId: "user-1",
        required: "sky:write",
        granted: "sky:read",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toContain("read-only-token");
  });

  it("issues a read-only token when sky:read is asked, and records its scope", async () => {
    auth.signInWithPassword.mockResolvedValue(tokens);
    const response = await tokenRequest({
      grant_type: "password",
      username: "a@example.com",
      password: "secret-123",
      scope: "sky:read",
    });
    expect(response.status).toBe(200);
    expect(session.restrictToken).toHaveBeenCalledWith("access", "user-1", ["sky:read"]);
    expect(await response.json()).toMatchObject({ access_token: "access", scope: "sky:read" });
  });

  it("gives every scope without the parameter, or with sky:write, and records nothing", async () => {
    auth.signInWithPassword.mockResolvedValue(tokens);
    const credentials = { grant_type: "password", username: "a@example.com", password: "secret-123" };
    const plain = await tokenRequest(credentials);
    const write = await tokenRequest({ ...credentials, scope: "sky:write" });
    expect(await plain.json()).toMatchObject({ scope: "sky:read sky:write" });
    expect(await write.json()).toMatchObject({ scope: "sky:read sky:write" });
    expect(session.restrictToken).not.toHaveBeenCalled();
  });

  it("refuses an unknown scope before asking Supabase", async () => {
    const response = await tokenRequest({
      grant_type: "password",
      username: "a@example.com",
      password: "secret-123",
      scope: "sky:read admin",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_scope" });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.token.refused", grant: "password", reason: "invalid_scope" }),
    ]);
  });

  it("never sends tokens whose scope could not be recorded, and closes their session", async () => {
    auth.signInWithPassword.mockResolvedValue(tokens);
    session.restrictToken.mockResolvedValue({ ok: false, kind: "unavailable", error: MIGRATION_MISSING });
    const missing = await tokenRequest({
      grant_type: "password",
      username: "a@example.com",
      password: "secret-123",
      scope: "sky:read",
    });
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({
      error: "temporarily_unavailable",
      error_description: MIGRATION_MISSING,
    });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });

    session.restrictToken.mockResolvedValue({ ok: false, kind: "failed", error: "x" });
    auth.signOut.mockRejectedValue(new Error("network down"));
    const failed = await tokenRequest({
      grant_type: "password",
      username: "a@example.com",
      password: "secret-123",
      scope: "sky:read",
    });
    expect(failed.status).toBe(503);
    const body = await failed.json();
    expect(body.error_description).toContain("scope");
    expect(body).not.toHaveProperty("access_token");
  });

  it("keeps the scope of the session on a refresh, whatever is asked", async () => {
    auth.refreshSession.mockResolvedValue(tokens);
    session.tokenScopes.mockResolvedValue({ ok: true, scopes: ["sky:read"] });
    const response = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: "refresh",
      scope: "sky:read sky:write",
    });
    expect(response.status).toBe(200);
    expect(session.tokenScopes).toHaveBeenCalledWith("access");
    expect(session.restrictToken).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ scope: "sky:read" });
  });

  it("answers 503 when the scope of a refreshed token cannot be read", async () => {
    auth.refreshSession.mockResolvedValue(tokens);
    session.tokenScopes.mockResolvedValue({ ok: false, kind: "unavailable", error: "Indisponible." });
    const response = await tokenRequest({ grant_type: "refresh_token", refresh_token: "refresh" });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "temporarily_unavailable" });
  });
});

describe("security log", () => {
  const expired: Session = {
    ok: false,
    kind: "unauthenticated",
    error: "Ce jeton est invalide ou expiré.",
  };

  function tokenRequest(body: Record<string, string>) {
    return tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body,
        headers: { "x-forwarded-for": "198.51.100.4" },
      }),
      noParams,
    );
  }

  it("logs a request without a session, with the route and the client's address", async () => {
    session.requireUser.mockResolvedValue(expired);
    await starsRoute.GET(
      request("/api/v1/stars?status=locked", { headers: { "x-forwarded-for": "198.51.100.4, 10.0.0.1" } }),
      noParams,
    );
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        type: "security",
        level: "warn",
        event: "api.unauthenticated",
        method: "GET",
        path: "/api/v1/stars",
        ip: "198.51.100.4",
        reason: "no_session",
      }),
    ]);
  });

  it("logs a refused token without writing the token", async () => {
    session.userFromToken.mockResolvedValue(expired);
    await starsRoute.GET(
      request("/api/v1/stars", { headers: { authorization: "Bearer stolen.jwt.value" } }),
      noParams,
    );
    await starsRoute.GET(
      request("/api/v1/stars", { headers: { authorization: "Basic dXNlcjpwYXNz" } }),
      noParams,
    );
    expect(securityLog.events().map((entry) => entry.reason)).toEqual([
      "invalid_token",
      "malformed_authorization",
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/stolen|dXNlcjpwYXNz/);
  });

  it("logs a write refused because it came from another site", async () => {
    await starsRoute.POST(
      request("/api/v1/stars", {
        method: "POST",
        body: { title: "x" },
        headers: { origin: "https://evil.example" },
      }),
      noParams,
    );
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "api.cross_site_refused",
        method: "POST",
        origin: "https://evil.example",
      }),
    ]);
  });

  it("logs nothing for a request that is let in", async () => {
    await starsRoute.GET(request("/api/v1/stars"), noParams);
    expect(securityLog.events()).toEqual([]);
  });

  it("logs the tokens issued, with the user but without the secrets", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {
        session: {
          access_token: "access-secret",
          refresh_token: "refresh-secret",
          expires_in: 3600,
          user: { id: "user-1", email: "a@example.com" },
        },
      },
      error: null,
    });
    await tokenRequest({ grant_type: "password", username: "a@example.com", password: "secret-123" });
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        level: "info",
        event: "auth.token.issued",
        grant: "password",
        userId: "user-1",
        scope: "sky:read sky:write",
        ip: "198.51.100.4",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/secret|a@example\.com/);
  });

  it("logs each refused token request with its reason", async () => {
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { status: 400, code: "invalid_credentials" },
    });
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { status: 400, code: "email_not_confirmed" },
    });
    auth.refreshSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    const password = { grant_type: "password", username: "a@example.com", password: "wrong-pass" };

    await tokenRequest(password);
    await tokenRequest(password);
    await tokenRequest({ grant_type: "refresh_token", refresh_token: "old" });
    await tokenRequest({ grant_type: "client_credentials" });
    await tokenRequest({ grant_type: "password" });

    expect(securityLog.events().map(({ event, grant, reason }) => ({ event, grant, reason }))).toEqual([
      { event: "auth.token.refused", grant: "password", reason: "invalid_credentials" },
      { event: "auth.token.refused", grant: "password", reason: "email_not_confirmed" },
      { event: "auth.token.refused", grant: "refresh_token", reason: "invalid_grant" },
      { event: "auth.token.refused", grant: "client_credentials", reason: "unsupported_grant_type" },
      { event: "auth.token.refused", grant: "password", reason: "invalid_request" },
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/wrong-pass|a@example\.com/);
  });

  it("logs the attempts refused for being too many", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { status: 429, code: "over_request_rate_limit" },
    });
    const response = await tokenRequest({
      grant_type: "password",
      username: "a@example.com",
      password: "secret-123",
    });
    expect(response.status).toBe(429);
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.token.rate_limited", reason: "rate_limited" }),
    ]);
  });
});

it("answers unknown API paths with a JSON 404", async () => {
  const response = await fallbackRoute.GET(request("/api/v1/nothing/here"), {
    params: Promise.resolve({ path: ["nothing", "here"] }),
  });
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "not_found" });
});
