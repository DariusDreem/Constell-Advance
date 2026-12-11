import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../lib/services/session";
import { FakeDatabase } from "./helpers/fake-supabase";
import {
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
} from "./helpers/sky-fixtures";

/*
 * Contract tests: real responses of the API, checked against the published
 * contract (docs/openapi.json, the file Redocly lints and /api/v1/openapi.json
 * serves). For each response, the status must be documented for the operation,
 * and the body must validate against the schema the contract gives for that
 * status (JSON Schema 2020-12, with ajv).
 *
 * The routes run with the real services and the real sky loader; only the
 * database is the in-memory fake, which applies row level security.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const session = vi.hoisted(() => ({
  requireUser: vi.fn<() => Promise<Session>>(),
  userFromToken: vi.fn<(token: string) => Promise<Session>>(),
  restrictToken: vi.fn(),
  tokenScopes: vi.fn(),
}));
vi.mock("@/lib/services/session", () => session);

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  refreshSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createTokenClient: () => ({ auth }) }));

const skyRoute = await import("../app/api/v1/sky/route");
const starsRoute = await import("../app/api/v1/stars/route");
const starRoute = await import("../app/api/v1/stars/[id]/route");
const hubsRoute = await import("../app/api/v1/hubs/route");
const domainRoute = await import("../app/api/v1/domains/[id]/route");
const tokenRoute = await import("../app/api/v1/auth/token/route");

// ── The contract ─────────────────────────────────────────────────────────────

type Node = Record<string, unknown>;

const contract = JSON.parse(
  readFileSync(path.join(__dirname, "..", "docs", "openapi.json"), "utf8"),
) as { paths: Record<string, Record<string, Node>>; components: Node };

const CONTRACT_ID = "https://constellation.example/openapi.json";
const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
// `paths` and `components` are OpenAPI, not JSON Schema: kept as plain data,
// so the "#/components/schemas/…" references resolve inside the contract.
ajv.addVocabulary(["paths", "components"]);
ajv.addSchema({ $id: CONTRACT_ID, paths: contract.paths, components: contract.components });

const pointer = (...parts: string[]) =>
  `#/${parts.map((part) => part.replace(/~/g, "~0").replace(/\//g, "~1")).join("/")}`;

function resolveRef(node: Node): Node {
  const ref = node.$ref;
  if (typeof ref !== "string") return node;
  return ref
    .replace(/^#\//, "")
    .split("/")
    .reduce<Node>((current, key) => current[key] as Node, contract as unknown as Node);
}

/**
 * Checks one response against the contract: documented status, documented
 * content type, and a body that validates against the documented schema.
 * Returns the parsed body.
 */
async function expectContract(response: Response, method: string, apiPath: string) {
  const operation = contract.paths[apiPath]?.[method.toLowerCase()] as Node | undefined;
  expect(operation, `${method} ${apiPath} est décrite dans le contrat`).toBeDefined();
  const responses = operation!.responses as Record<string, Node>;
  const status = String(response.status);
  expect(Object.keys(responses), `${method} ${apiPath} documente le statut ${status}`).toContain(
    status,
  );

  const documented = resolveRef(responses[status]);
  const content = documented.content as Record<string, Node> | undefined;
  const text = await response.text();
  if (!content) {
    expect(text, `${method} ${apiPath} ${status} n'a pas de corps`).toBe("");
    return undefined;
  }

  const mediaType = (response.headers.get("content-type") ?? "").split(";")[0].trim();
  expect(Object.keys(content), `${method} ${apiPath} ${status} en ${mediaType}`).toContain(
    mediaType,
  );
  for (const header of Object.keys((documented.headers as Node | undefined) ?? {})) {
    expect(response.headers.get(header), `en-tête ${header}`).not.toBeNull();
  }

  // The schema is reached inside the contract itself, wherever it is written:
  // in components (via $ref) or inline in the operation.
  const schemaPath = responses[status].$ref
    ? `${(responses[status].$ref as string).slice(1)}/content/${mediaType.replace("/", "~1")}/schema`
    : pointer("paths", apiPath, method.toLowerCase(), "responses", status, "content", mediaType, "schema").slice(1);
  const validate = ajv.getSchema(`${CONTRACT_ID}#${schemaPath}`);
  expect(validate, `schéma de ${method} ${apiPath} ${status}`).toBeDefined();
  const body = JSON.parse(text) as unknown;
  const valid = validate!(body);
  expect(validate!.errors ?? [], `${method} ${apiPath} ${status} respecte son schéma`).toEqual([]);
  expect(valid).toBe(true);
  return body;
}

// ── Requests ─────────────────────────────────────────────────────────────────

function request(
  url: string,
  { method = "GET", body, form }: { method?: string; body?: unknown; form?: string } = {},
) {
  const headers: Record<string, string> = { host: "localhost" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (form !== undefined) headers["content-type"] = "application/x-www-form-urlencoded";
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers,
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
}

/** A star as the API receives it: no id (in the path, or made by the server) and no date. */
function starBody(id: string, extra: Record<string, unknown> = {}) {
  const body: Record<string, unknown> = starInput(id, extra);
  delete body.id;
  delete body.createdAt;
  return body;
}

const noParams = { params: Promise.resolve({}) };
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

let db: FakeDatabase;

beforeEach(() => {
  vi.clearAllMocks();
  db = new FakeDatabase()
    .seed("hubs", [hubRow(HUB_ALICE, ALICE, { name: "Vie pro", x: 120, y: -40 })])
    .seed("domains", [domainRow(DOMAIN_SPORT, ALICE), domainRow(DOMAIN_BOB, BOB)])
    .seed("stars", [
      starRow(STAR_5KM, ALICE),
      starRow(STAR_10KM, ALICE),
      starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB }),
    ])
    .seed("star_prerequisites", [linkRow(STAR_10KM, STAR_5KM, ALICE)]);
  session.requireUser.mockImplementation(async () => ({ ok: true, ...db.as(ALICE) }));
  session.restrictToken.mockResolvedValue({ ok: true });
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("Contrat : réponses de succès", () => {
  it("GET /sky renvoie un Sky conforme", async () => {
    // Act
    const response = await skyRoute.GET(request("/api/v1/sky"), noParams);

    // Assert
    const sky = (await expectContract(response, "GET", "/sky")) as { stars: unknown[] };
    expect(response.status).toBe(200);
    expect(sky.stars).toHaveLength(2);
  });

  it("GET /stars renvoie une liste de Star conformes, avec leur statut", async () => {
    // Act
    const response = await starsRoute.GET(request("/api/v1/stars"), noParams);

    // Assert
    const stars = (await expectContract(response, "GET", "/stars")) as { status: string }[];
    expect(stars.map((star) => star.status)).toEqual(["available", "locked"]);
  });

  it("POST /stars renvoie 201, un Star conforme et l'en-tête Location", async () => {
    // Arrange
    const body = starBody(UNKNOWN_ID, { title: "Semi" });

    // Act
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body }),
      noParams,
    );

    // Assert
    expect(response.status).toBe(201);
    await expectContract(response, "POST", "/stars");
  });

  it("GET /hubs renvoie une liste de Hub conformes", async () => {
    // Act
    const response = await hubsRoute.GET(request("/api/v1/hubs"), noParams);

    // Assert
    const hubs = await expectContract(response, "GET", "/hubs");
    expect(hubs).toEqual([{ id: HUB_ALICE, name: "Vie pro", position: 0, x: 120, y: -40 }]);
  });

  it("GET /domains/{id} renvoie un Domain conforme, et DELETE répond 204 sans corps", async () => {
    // Act
    const read = await domainRoute.GET(request(`/api/v1/domains/${DOMAIN_SPORT}`), withId(DOMAIN_SPORT));
    const removed = await domainRoute.DELETE(
      request(`/api/v1/domains/${DOMAIN_SPORT}`, { method: "DELETE" }),
      withId(DOMAIN_SPORT),
    );

    // Assert
    await expectContract(read, "GET", "/domains/{id}");
    expect(removed.status).toBe(204);
    await expectContract(removed, "DELETE", "/domains/{id}");
  });

  it("POST /auth/token renvoie un Token conforme", async () => {
    // Arrange
    auth.signInWithPassword.mockResolvedValue({
      data: {
        session: {
          access_token: "access",
          refresh_token: "refresh",
          expires_in: 3600,
          user: { id: ALICE.id, email: ALICE.email },
        },
      },
      error: null,
    });

    // Act
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        form: `grant_type=password&username=${encodeURIComponent(ALICE.email)}&password=secret-123&scope=sky%3Aread`,
      }),
      noParams,
    );

    // Assert
    expect(response.status).toBe(200);
    const body = await expectContract(response, "POST", "/auth/token");
    expect(body).toMatchObject({ scope: "sky:read" });
  });
});

describe("Contrat : réponses d'erreur", () => {
  it("la règle métier refusée renvoie un Problem 409 conforme", async () => {
    // Arrange : 10 km dépend de 5 km, qui n'est pas atteint
    const body = starBody(STAR_10KM, {
      achievedAt: "2026-12-10T10:00:00Z",
      prerequisiteIds: [STAR_5KM],
    });

    // Act
    const response = await starRoute.PUT(
      request(`/api/v1/stars/${STAR_10KM}`, { method: "PUT", body }),
      withId(STAR_10KM),
    );

    // Assert
    const problem = (await expectContract(response, "PUT", "/stars/{id}")) as { detail: string };
    expect(response.status).toBe(409);
    expect(problem.detail).toBe("Ce palier est verrouillé : atteins d'abord ses prérequis.");
  });

  it("un corps invalide renvoie un Problem 400 conforme, champ par champ", async () => {
    // Act
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: { title: "" } }),
      noParams,
    );

    // Assert
    const problem = (await expectContract(response, "POST", "/stars")) as { errors: unknown[] };
    expect(response.status).toBe(400);
    expect(problem.errors.length).toBeGreaterThan(0);
  });

  it("le palier d'un autre utilisateur renvoie un Problem 404 conforme", async () => {
    // Act
    const response = await starRoute.GET(request(`/api/v1/stars/${STAR_BOB}`), withId(STAR_BOB));

    // Assert
    expect(response.status).toBe(404);
    await expectContract(response, "GET", "/stars/{id}");
  });

  it("sans session, la réponse est un Problem 401 conforme", async () => {
    // Arrange
    session.requireUser.mockResolvedValue({
      ok: false,
      kind: "unauthenticated",
      error: "Ta session a expiré : reconnecte-toi.",
    });

    // Act
    const response = await skyRoute.GET(request("/api/v1/sky"), noParams);

    // Assert
    expect(response.status).toBe(401);
    await expectContract(response, "GET", "/sky");
  });

  it("un filtre invalide renvoie un Problem 400 conforme", async () => {
    // Act
    const response = await starsRoute.GET(request("/api/v1/stars?status=fini"), noParams);

    // Assert
    expect(response.status).toBe(400);
    await expectContract(response, "GET", "/stars");
  });

  it("un jeton sky:read qui écrit reçoit un Problem 403 conforme", async () => {
    // Arrange
    session.requireUser.mockImplementation(async () => ({
      ok: true,
      ...db.as(ALICE, { scopes: ["sky:read"] }),
    }));

    // Act
    const response = await starsRoute.POST(
      request("/api/v1/stars", { method: "POST", body: starBody(STAR_5KM) }),
      noParams,
    );

    // Assert
    expect(response.status).toBe(403);
    const body = await expectContract(response, "POST", "/stars");
    expect(body).toMatchObject({ code: "insufficient_scope" });
  });

  it("un scope inconnu renvoie une TokenError 400 conforme", async () => {
    // Act
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: { grant_type: "password", username: ALICE.email, password: "secret-123", scope: "admin" },
      }),
      noParams,
    );

    // Assert
    expect(response.status).toBe(400);
    const body = await expectContract(response, "POST", "/auth/token");
    expect(body).toMatchObject({ error: "invalid_scope" });
  });

  it("des identifiants refusés renvoient une TokenError 400 conforme", async () => {
    // Arrange
    auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { status: 400, code: "invalid_credentials" },
    });

    // Act
    const response = await tokenRoute.POST(
      request("/api/v1/auth/token", {
        method: "POST",
        body: { grant_type: "password", username: ALICE.email, password: "mauvais-mot" },
      }),
      noParams,
    );

    // Assert
    expect(response.status).toBe(400);
    await expectContract(response, "POST", "/auth/token");
  });
});
