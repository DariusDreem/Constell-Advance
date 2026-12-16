import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../lib/services/session";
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
  STAR_10KM,
  STAR_5KM,
  STAR_BOB,
  starInput,
  starRow,
} from "../helpers/sky-fixtures";

/*
 * Every protected entry point of the REST API, refused three ways:
 * - without a valid token: 401, and nothing read or written;
 * - with a sky:read token: a write gets 403 insufficient_scope, a read passes;
 * - aimed at another user's object: 404 (or the refusal its rule gives), and
 *   that user's sky is left as it was, and never sent back.
 * The list of entry points comes from the contract (docs/openapi.json): an
 * operation added without its cases here fails the first test.
 *
 * The routes run with the real services and the real sky loader; the database
 * is the in-memory fake, which applies row level security.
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
vi.mock("@/lib/supabase/server", () => ({ createTokenClient: vi.fn() }));

const skyRoute = await import("../../app/api/v1/sky/route");
const hubsRoute = await import("../../app/api/v1/hubs/route");
const hubRoute = await import("../../app/api/v1/hubs/[id]/route");
const placementRoute = await import("../../app/api/v1/hubs/placement/route");
const domainsRoute = await import("../../app/api/v1/domains/route");
const domainRoute = await import("../../app/api/v1/domains/[id]/route");
const orderRoute = await import("../../app/api/v1/domains/order/route");
const starsRoute = await import("../../app/api/v1/stars/route");
const starRoute = await import("../../app/api/v1/stars/[id]/route");
const logoutRoute = await import("../../app/api/v1/auth/logout/route");

type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** A request from an API client, with its bearer token. */
function call(handler: Handler, method: string, url: string, { id, body }: { id?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { host: "localhost", authorization: "Bearer jeton" };
  if (body !== undefined) headers["content-type"] = "application/json";
  const request = new NextRequest(`http://localhost/api/v1${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const params: Record<string, string> = id ? { id } : {};
  return handler(request, { params: Promise.resolve(params) });
}

const hub = { name: "Centre", position: 0 };
const domain = (hubId: string | null) => ({ name: "Sportif", color: "#7dd3fc", position: 0, hubId });
function star(extra: Record<string, unknown> = {}) {
  const body: Record<string, unknown> = starInput(STAR_5KM, extra);
  delete body.id;
  delete body.createdAt;
  return body;
}

interface Case {
  /** Alice's request on her own sky. */
  own: () => Promise<Response>;
  /** The same request aimed at Bob's sky. */
  foreign: () => Promise<Response>;
  /** What Alice gets for it. */
  foreignStatus: number;
}

const CASES: Record<string, Case> = {
  "GET /sky": {
    own: () => call(skyRoute.GET as Handler, "GET", "/sky"),
    foreign: () => call(skyRoute.GET as Handler, "GET", "/sky"),
    foreignStatus: 200,
  },
  "GET /hubs": {
    own: () => call(hubsRoute.GET as Handler, "GET", "/hubs"),
    foreign: () => call(hubsRoute.GET as Handler, "GET", "/hubs"),
    foreignStatus: 200,
  },
  "POST /hubs": {
    own: () => call(hubsRoute.POST as Handler, "POST", "/hubs", { body: hub }),
    // The id of Bob's centre is taken: no row is replaced.
    foreign: () => call(hubsRoute.POST as Handler, "POST", "/hubs", { body: { ...hub, id: HUB_BOB } }),
    foreignStatus: 409,
  },
  "GET /hubs/{id}": {
    own: () => call(hubRoute.GET as Handler, "GET", `/hubs/${HUB_ALICE}`, { id: HUB_ALICE }),
    foreign: () => call(hubRoute.GET as Handler, "GET", `/hubs/${HUB_BOB}`, { id: HUB_BOB }),
    foreignStatus: 404,
  },
  "PUT /hubs/{id}": {
    own: () => call(hubRoute.PUT as Handler, "PUT", `/hubs/${HUB_ALICE}`, { id: HUB_ALICE, body: hub }),
    foreign: () => call(hubRoute.PUT as Handler, "PUT", `/hubs/${HUB_BOB}`, { id: HUB_BOB, body: hub }),
    foreignStatus: 404,
  },
  "DELETE /hubs/{id}": {
    own: () => call(hubRoute.DELETE as Handler, "DELETE", `/hubs/${HUB_ALICE}`, { id: HUB_ALICE }),
    foreign: () => call(hubRoute.DELETE as Handler, "DELETE", `/hubs/${HUB_BOB}`, { id: HUB_BOB }),
    foreignStatus: 404,
  },
  "PUT /hubs/placement": {
    own: () =>
      call(placementRoute.PUT as Handler, "PUT", "/hubs/placement", { body: [{ hubId: HUB_ALICE, x: 1, y: 1 }] }),
    foreign: () =>
      call(placementRoute.PUT as Handler, "PUT", "/hubs/placement", { body: [{ hubId: HUB_BOB, x: 1, y: 1 }] }),
    foreignStatus: 404,
  },
  "DELETE /hubs/placement": {
    own: () => call(placementRoute.DELETE as Handler, "DELETE", "/hubs/placement"),
    // Only Alice's positions are forgotten; Bob's stay (checked below).
    foreign: () => call(placementRoute.DELETE as Handler, "DELETE", "/hubs/placement"),
    foreignStatus: 204,
  },
  "GET /domains": {
    own: () => call(domainsRoute.GET as Handler, "GET", "/domains"),
    foreign: () => call(domainsRoute.GET as Handler, "GET", "/domains"),
    foreignStatus: 200,
  },
  "POST /domains": {
    own: () => call(domainsRoute.POST as Handler, "POST", "/domains", { body: domain(HUB_ALICE) }),
    // A domain cannot be hung on Bob's centre (composite foreign key).
    foreign: () => call(domainsRoute.POST as Handler, "POST", "/domains", { body: domain(HUB_BOB) }),
    foreignStatus: 400,
  },
  "GET /domains/{id}": {
    own: () => call(domainRoute.GET as Handler, "GET", `/domains/${DOMAIN_SPORT}`, { id: DOMAIN_SPORT }),
    foreign: () => call(domainRoute.GET as Handler, "GET", `/domains/${DOMAIN_BOB}`, { id: DOMAIN_BOB }),
    foreignStatus: 404,
  },
  "PUT /domains/{id}": {
    own: () =>
      call(domainRoute.PUT as Handler, "PUT", `/domains/${DOMAIN_SPORT}`, { id: DOMAIN_SPORT, body: domain(HUB_ALICE) }),
    foreign: () =>
      call(domainRoute.PUT as Handler, "PUT", `/domains/${DOMAIN_BOB}`, { id: DOMAIN_BOB, body: domain(null) }),
    foreignStatus: 404,
  },
  "DELETE /domains/{id}": {
    own: () => call(domainRoute.DELETE as Handler, "DELETE", `/domains/${DOMAIN_SPORT}`, { id: DOMAIN_SPORT }),
    foreign: () => call(domainRoute.DELETE as Handler, "DELETE", `/domains/${DOMAIN_BOB}`, { id: DOMAIN_BOB }),
    foreignStatus: 404,
  },
  "PUT /domains/order": {
    own: () =>
      call(orderRoute.PUT as Handler, "PUT", "/domains/order", { body: [{ id: DOMAIN_SPORT, position: 1 }] }),
    foreign: () =>
      call(orderRoute.PUT as Handler, "PUT", "/domains/order", {
        body: [{ id: DOMAIN_SPORT, position: 1 }, { id: DOMAIN_BOB, position: 2 }],
      }),
    foreignStatus: 404,
  },
  "GET /stars": {
    own: () => call(starsRoute.GET as Handler, "GET", "/stars"),
    foreign: () => call(starsRoute.GET as Handler, "GET", `/stars?domainId=${DOMAIN_BOB}`),
    foreignStatus: 200,
  },
  "POST /stars": {
    own: () => call(starsRoute.POST as Handler, "POST", "/stars", { body: star() }),
    // Bob's star cannot become a prerequisite of Alice's.
    foreign: () => call(starsRoute.POST as Handler, "POST", "/stars", { body: star({ prerequisiteIds: [STAR_BOB] }) }),
    foreignStatus: 400,
  },
  "GET /stars/{id}": {
    own: () => call(starRoute.GET as Handler, "GET", `/stars/${STAR_5KM}`, { id: STAR_5KM }),
    foreign: () => call(starRoute.GET as Handler, "GET", `/stars/${STAR_BOB}`, { id: STAR_BOB }),
    foreignStatus: 404,
  },
  "PUT /stars/{id}": {
    own: () => call(starRoute.PUT as Handler, "PUT", `/stars/${STAR_5KM}`, { id: STAR_5KM, body: star() }),
    foreign: () =>
      call(starRoute.PUT as Handler, "PUT", `/stars/${STAR_BOB}`, { id: STAR_BOB, body: star({ domainId: DOMAIN_BOB }) }),
    foreignStatus: 404,
  },
  "DELETE /stars/{id}": {
    own: () => call(starRoute.DELETE as Handler, "DELETE", `/stars/${STAR_10KM}`, { id: STAR_10KM }),
    foreign: () => call(starRoute.DELETE as Handler, "DELETE", `/stars/${STAR_BOB}`, { id: STAR_BOB }),
    foreignStatus: 404,
  },
  // A session can only close itself: no identifier names another user's.
  "POST /auth/logout": {
    own: () => call(logoutRoute.POST as Handler, "POST", "/auth/logout"),
    foreign: () => call(logoutRoute.POST as Handler, "POST", "/auth/logout"),
    foreignStatus: 204,
  },
};

// ── The entry points of the contract ─────────────────────────────────────────

type Node = Record<string, unknown>;
const contract = JSON.parse(
  readFileSync(path.join(__dirname, "..", "..", "docs", "openapi.json"), "utf8"),
) as { paths: Record<string, Record<string, Node>> };

const METHODS = ["get", "post", "put", "patch", "delete"];
const operations = Object.entries(contract.paths).flatMap(([apiPath, item]) =>
  METHODS.filter((method) => item[method]).map((method) => ({
    key: `${method.toUpperCase()} ${apiPath}`,
    operation: item[method],
  })),
);
/** Public operations declare `security: []`; every other one inherits the root requirement. */
const PROTECTED = operations
  .filter(({ operation }) => !(Array.isArray(operation.security) && operation.security.length === 0))
  .map(({ key }) => key);
/** The operations that need sky:write, as the contract says. */
const WRITES = new Set(
  operations
    .filter(({ operation }) => JSON.stringify(operation.security ?? []).includes("sky:write"))
    .map(({ key }) => key),
);

// ── The data ─────────────────────────────────────────────────────────────────

let db: FakeDatabase;
const BOB_IDS = [BOB.id, HUB_BOB, DOMAIN_BOB, STAR_BOB];

beforeEach(() => {
  vi.clearAllMocks();
  db = new FakeDatabase()
    .seed("hubs", [hubRow(HUB_ALICE, ALICE), hubRow(HUB_BOB, BOB, { name: "À Bob", x: 5, y: 5 })])
    .seed("sky_settings", [{ user_id: BOB.id, main_x: 3, main_y: 3 }])
    .seed("domains", [
      domainRow(DOMAIN_SPORT, ALICE, { hub_id: HUB_ALICE }),
      domainRow(DOMAIN_BOB, BOB, { name: "À Bob", hub_id: HUB_BOB }),
    ])
    .seed("stars", [
      starRow(STAR_5KM, ALICE),
      starRow(STAR_10KM, ALICE),
      starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB }),
    ])
    .seed("star_prerequisites", [linkRow(STAR_10KM, STAR_5KM, ALICE)]);
  session.userFromToken.mockImplementation(async () => ({ ok: true, ...db.as(ALICE) }));
});

/** Bob's whole sky, to compare before and after. */
function bobsSky() {
  return (["hubs", "sky_settings", "domains", "stars", "star_prerequisites"] as const).map((table) =>
    db.rows(table).filter((row) => row.user_id === BOB.id),
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("Contrôle d'accès de chaque point d'entrée protégé", () => {
  it("chaque opération protégée du contrat a ses cas de refus", () => {
    expect(PROTECTED.length).toBeGreaterThan(0);
    expect(Object.keys(CASES).sort()).toEqual([...PROTECTED].sort());
  });

  it.each(PROTECTED)("%s : répond normalement à son propriétaire", async (key) => {
    // Act
    const response = await CASES[key].own();

    // Assert: the refusals below come from the checks, not from a broken request.
    expect(response.status, await response.clone().text()).toBeLessThan(300);
  });

  it.each(PROTECTED)("%s : sans jeton valide, 401 sans rien lire ni écrire", async (key) => {
    // Arrange
    session.userFromToken.mockResolvedValue({
      ok: false,
      kind: "unauthenticated",
      error: "Ce jeton est invalide ou expiré.",
    });

    // Act
    const response = await CASES[key].own();

    // Assert
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toMatch(/^Bearer /);
    expect(db.log).toEqual([]);
    expect(db.signOuts).toEqual([]);
  });

  it.each(PROTECTED)("%s : avec un jeton sky:read, seul ce qui n'exige pas sky:write passe", async (key) => {
    // Arrange
    session.userFromToken.mockImplementation(async () => ({
      ok: true,
      ...db.as(ALICE, { scopes: ["sky:read"] }),
    }));

    // Act
    const response = await CASES[key].own();

    // Assert
    if (WRITES.has(key)) {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "insufficient_scope" });
      expect(response.headers.get("www-authenticate")).toContain('scope="sky:write"');
      expect(db.writes()).toEqual([]);
    } else {
      expect(response.status).toBeLessThan(300);
    }
  });

  it.each(PROTECTED)("%s : l'objet d'un autre utilisateur est refusé et reste intact", async (key) => {
    // Arrange
    const before = bobsSky();

    // Act
    const response = await CASES[key].foreign();
    const text = await response.text();

    // Assert
    expect(response.status, text).toBe(CASES[key].foreignStatus);
    expect(bobsSky()).toEqual(before);
    for (const id of BOB_IDS) expect(text).not.toContain(id);
  });
});
