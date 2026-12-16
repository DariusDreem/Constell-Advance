import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountUser } from "../../lib/constellation/types";
import type { Scope } from "../../lib/security/scopes";
import type { Session } from "../../lib/services/session";
import { FakeDatabase } from "../helpers/fake-supabase";
import { captureSecurityLog } from "../helpers/security-log";
import { ALICE, BOB } from "../helpers/sky-fixtures";

/*
 * The requests saved in http/*.http are run by hand against the preview, with
 * VS Code's REST Client (see http/README.md). This test runs the same files,
 * unchanged, against the real routes and services, with the in-memory database
 * and a stand-in for Supabase Auth. Each request must answer the status given
 * by its "# Attendu :" line, and the JSON fields that line quotes. So the saved
 * requests stay valid when the API changes, and their expected results are
 * right before anyone runs them.
 *
 * Only what the REST Client syntax used in these files needs is understood:
 * `@name = value` variables, `{{$dotenv NAME}}`, `# @name request` and
 * `{{request.response.body.$.field}}`.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

// ── A stand-in for Supabase Auth: accounts, sessions and their tokens ───────

interface AuthSession {
  user: AccountUser;
  scopes: Scope[];
  refreshToken: string;
}

const auth = vi.hoisted(() => ({
  accounts: new Map<string, { password: string; user: AccountUser }>(),
  tokens: new Map<string, AuthSession>(),
  issued: 0,
}));

function issue(session: AuthSession) {
  auth.issued += 1;
  const accessToken = `jeton-${auth.issued}`;
  auth.tokens.set(accessToken, session);
  return {
    data: {
      session: {
        access_token: accessToken,
        refresh_token: session.refreshToken,
        expires_in: 3600,
        user: session.user,
      },
    },
    error: null,
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createTokenClient: () => ({
    auth: {
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        const account = auth.accounts.get(email);
        if (!account || account.password !== password) {
          return { data: { session: null }, error: { code: "invalid_credentials", status: 400 } };
        }
        return issue({ user: account.user, scopes: ["sky:read", "sky:write"], refreshToken: `rafraichir-${email}-${auth.issued}` });
      },
      refreshSession: async ({ refresh_token }: { refresh_token: string }) => {
        const session = [...auth.tokens.values()].find((s) => s.refreshToken === refresh_token);
        // A session closed by POST /auth/logout gives no new token.
        const closed = db.signOuts.some(({ token }) => token !== null && auth.tokens.get(token) === session);
        return session && !closed
          ? issue(session)
          : { data: { session: null }, error: { code: "invalid_grant", status: 400 } };
      },
      signOut: async () => ({ error: null }),
    },
  }),
}));

let db: FakeDatabase;

vi.mock("@/lib/services/session", () => ({
  requireUser: async (): Promise<Session> => ({ ok: false, kind: "unauthenticated", error: "Pas de cookie ici." }),
  userFromToken: async (token: string): Promise<Session> => {
    const session = auth.tokens.get(token);
    if (!session) return { ok: false, kind: "unauthenticated", error: "Ce jeton est invalide ou expiré." };
    return { ok: true, ...db.as(session.user, { scopes: session.scopes }) };
  },
  restrictToken: async (token: string, _userId: string, scopes: Scope[]) => {
    auth.tokens.get(token)!.scopes = scopes;
    return { ok: true };
  },
  tokenScopes: async (token: string) => ({ ok: true, scopes: auth.tokens.get(token)!.scopes }),
}));

// ── The routes, by path under /api/v1 ───────────────────────────────────────

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Response | Promise<Response>;
type RouteModule = Partial<Record<string, Handler>>;

const ROUTES: [RegExp, RouteModule][] = [
  [/^\/sky$/, await import("../../app/api/v1/sky/route")],
  [/^\/hubs$/, await import("../../app/api/v1/hubs/route")],
  [/^\/hubs\/placement$/, await import("../../app/api/v1/hubs/placement/route")],
  [/^\/hubs\/([^/]+)$/, await import("../../app/api/v1/hubs/[id]/route")],
  [/^\/domains$/, await import("../../app/api/v1/domains/route")],
  [/^\/domains\/order$/, await import("../../app/api/v1/domains/order/route")],
  [/^\/domains\/([^/]+)$/, await import("../../app/api/v1/domains/[id]/route")],
  [/^\/stars$/, await import("../../app/api/v1/stars/route")],
  [/^\/stars\/([^/]+)$/, await import("../../app/api/v1/stars/[id]/route")],
  [/^\/auth\/token$/, await import("../../app/api/v1/auth/token/route")],
  [/^\/auth\/logout$/, await import("../../app/api/v1/auth/logout/route")],
  [/^\/openapi\.json$/, await import("../../app/api/v1/openapi.json/route")],
] as unknown as [RegExp, RouteModule][];

// ── Reading the .http files ─────────────────────────────────────────────────

const HTTP_DIR = path.join(__dirname, "..", "..", "http");
const FILES = readdirSync(HTTP_DIR).filter((file) => file.endsWith(".http")).sort();

/** What http/.env would hold: the same names, test values. */
const DOTENV: Record<string, string> = {
  BASE_URL: "http://localhost",
  ALICE_EMAIL: ALICE.email,
  ALICE_PASSWORD: "mot de passe d'Alice",
  BOB_EMAIL: BOB.email,
  BOB_PASSWORD: "mot de passe de Bob",
  SUPABASE_URL: "https://projet.supabase.co",
  SUPABASE_ANON_KEY: "cle-publique-anon",
  VERCEL_BYPASS: "",
};

interface SavedRequest {
  title: string;
  name?: string;
  expected: string;
  method: string;
  url: string;
  headers: [string, string][];
  body: string;
}

function parse(text: string): { variables: Record<string, string>; requests: SavedRequest[] } {
  const variables = Object.fromEntries(
    [...text.matchAll(/^@(\w+)\s*=\s*(.*)$/gm)].map((match) => [match[1], match[2].trim()]),
  );
  const blocks = text.split(/^###/m).slice(1);
  const requests = blocks.map((block) => {
    const lines = block.split(/\r?\n/);
    const start = lines.findIndex((line) => /^(GET|POST|PUT|PATCH|DELETE) /.test(line));
    const method = lines[start].split(" ")[0];
    const url = lines[start].slice(method.length + 1).trim();
    const end = lines.findIndex((line, index) => index > start && line.trim() === "");
    const headerLines = lines.slice(start + 1, end === -1 ? undefined : end);
    return {
      title: lines[0].trim(),
      name: /^# @name (\w+)/m.exec(block)?.[1],
      expected: /^# Attendu : (.+)$/m.exec(block)?.[1] ?? "",
      method,
      url,
      headers: headerLines.map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as [string, string];
      }),
      body: end === -1 ? "" : lines.slice(end + 1).join("\n").trim(),
    };
  });
  return { variables, requests };
}

const parsed = FILES.map((file) => ({ file, ...parse(readFileSync(path.join(HTTP_DIR, file), "utf8")) }));

/** Replaces the {{…}} of REST Client, the way it does, until nothing is left to replace. */
function resolve(text: string, variables: Record<string, string>, responses: Record<string, unknown>): string {
  let current = text;
  for (let pass = 0; pass < 5; pass += 1) {
    current = current.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (whole, expression: string) => {
      const dotenv = /^\$dotenv (\w+)$/.exec(expression);
      if (dotenv) return DOTENV[dotenv[1]] ?? whole;
      const response = /^(\w+)\.response\.body\.\$\.(\w+)$/.exec(expression);
      if (response) {
        const body = responses[response[1]] as Record<string, unknown> | undefined;
        if (!body) throw new Error(`La requête « ${response[1]} » n'a pas encore été lancée.`);
        return String(body[response[2]]);
      }
      return variables[expression] ?? whole;
    });
  }
  return current;
}

/** Runs one saved request against the routes; null when it is not sent to the API. */
async function send(request: SavedRequest, variables: Record<string, string>, responses: Record<string, unknown>) {
  const url = new URL(resolve(request.url, variables, responses));
  if (url.origin !== DOTENV.BASE_URL) return null;
  const apiPath = url.pathname.replace(/^\/api\/v1/, "");
  const route = ROUTES.find(([pattern]) => pattern.test(apiPath));
  if (!route) throw new Error(`Aucune route pour ${apiPath}`);
  const id = route[0].exec(apiPath)?.[1];
  const params: Record<string, string> = id ? { id } : {};
  const handler = route[1][request.method];
  if (!handler) throw new Error(`${request.method} ${apiPath} n'existe pas`);
  const headers = new Headers({ host: "localhost" });
  for (const [name, value] of request.headers) headers.set(name, resolve(value, variables, responses));
  const body = request.body ? resolve(request.body, variables, responses) : undefined;
  return handler(new NextRequest(url, { method: request.method, headers, body }), {
    params: Promise.resolve(params),
  });
}

/** The JSON fields an "Attendu" line quotes, e.g. "scope": "sky:read" or "x": 123. */
function quotedFields(expected: string): [string, unknown][] {
  return [...expected.matchAll(/"(\w+)": ("[^"]*"|-?\d+|null)/g)].map((match) => [
    match[1],
    JSON.parse(match[2]) as unknown,
  ]);
}

// ── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  captureSecurityLog();
  db = new FakeDatabase();
  auth.tokens.clear();
  auth.accounts.clear();
  auth.accounts.set(ALICE.email, { password: DOTENV.ALICE_PASSWORD, user: ALICE });
  auth.accounts.set(BOB.email, { password: DOTENV.BOB_PASSWORD, user: BOB });
});

describe("Requêtes enregistrées dans http/*.http", () => {
  it("couvrent les trois refus demandés, dans trois fichiers", () => {
    expect(FILES).toEqual(["1-sans-jeton.http", "2-mauvais-role.http", "3-objet-d-un-autre.http"]);
  });

  it.each(parsed)("$file : chaque requête annonce son résultat et lit ses secrets dans http/.env", ({ requests, file }) => {
    const text = readFileSync(path.join(HTTP_DIR, file), "utf8");
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(request.expected, `${file} ${request.title}`).toMatch(/^\d{3}\b/);
    }
    // No real token or password is written in the files: a JWT written in
    // them has no signature, or an obviously fake one made of "A".
    for (const [jwt, signature] of text.matchAll(/eyJ[\w-]*\.eyJ[\w-]*\.([\w-]*)/g)) {
      expect(signature, jwt).toMatch(/^A*$/);
    }
    for (const match of text.matchAll(/"(password|username)": "([^"]*)"/g)) {
      expect(match[2]).toMatch(/^\{\{\$dotenv \w+\}\}$/);
    }
  });

  it("3-objet-d-un-autre.http vise chaque opération protégée du contrat", () => {
    const contract = JSON.parse(
      readFileSync(path.join(__dirname, "..", "..", "docs", "openapi.json"), "utf8"),
    ) as { paths: Record<string, Record<string, { security?: unknown[] }>> };
    const protectedOperations = Object.entries(contract.paths).flatMap(([apiPath, item]) =>
      Object.entries(item)
        .filter(([, operation]) => !(Array.isArray(operation.security) && operation.security.length === 0))
        .map(([method]) => `${method.toUpperCase()} ${apiPath}`),
    );
    const { requests } = parsed.find(({ file }) => file === "3-objet-d-un-autre.http")!;
    const aimed = new Set(
      requests
        .filter((request) => request.url.startsWith("{{api}}"))
        .map((request) => {
          const apiPath = request.url
            .slice("{{api}}".length)
            .split("?")[0]
            .replace(/\{\{[^}]+\}\}/g, "{id}");
          return `${request.method} ${apiPath}`;
        }),
    );
    expect(protectedOperations.filter((operation) => !aimed.has(operation))).toEqual([]);
  });

  it.each(parsed)("$file : chaque requête obtient le résultat annoncé", async ({ requests, variables, file }) => {
    const responses: Record<string, unknown> = {};
    const notSent: string[] = [];
    for (const request of requests) {
      const label = `${file} ${request.title}`;
      const response = await send(request, variables, responses);
      if (!response) {
        notSent.push(request.title);
        continue;
      }
      const text = await response.text();
      const body = text && response.headers.get("content-type")?.includes("json") ? (JSON.parse(text) as unknown) : null;
      if (request.name) responses[request.name] = body;

      expect(response.status, `${label} : ${text}`).toBe(Number(request.expected.slice(0, 3)));
      for (const [field, value] of quotedFields(request.expected)) {
        expect((body as Record<string, unknown>)[field], `${label} : ${field}`).toEqual(value);
      }
      if (response.status === 401) {
        expect(response.headers.get("www-authenticate"), label).toBe('Bearer realm="constellation"');
      }
    }
    // Only the call to Supabase itself (2.10) leaves the API: it stays to be run by hand.
    expect(notSent).toEqual(file === "2-mauvais-role.http" ? [expect.stringMatching(/^2\.10 /)] : []);
  });
});
