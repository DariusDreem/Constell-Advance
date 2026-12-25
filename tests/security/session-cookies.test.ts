import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Attributes of the session cookies, read in the Set-Cookie headers sent to the
 * browser (lib/supabase/cookies.ts). `@supabase/ssr` is the real package here,
 * unlike in proxy.test.ts: it is the one that writes the attributes, readable
 * by JavaScript unless told otherwise. Only the network is replaced.
 */

vi.mock("server-only", () => ({}));
// The token check is tested in tests/security/jwt.test.ts: no key is fetched here.
vi.mock("@/lib/supabase/jwt", () => ({
  tokenIssuer: (url: string) => ({ issuer: `${url}/auth/v1` }),
  verifyAccessToken: async () => ({ ok: false, reason: "invalid", rule: "claim:exp" }),
}));

/** Stands for the response of a Server Action: `cookies()` writes its Set-Cookie headers. */
const action = vi.hoisted(() => ({ response: null as unknown as NextResponse }));
vi.mock("next/headers", () => ({ cookies: async () => action.response.cookies }));

const { proxy } = await import("../../proxy");
const { createClient } = await import("../../lib/supabase/server");

const SESSION_COOKIE = "sb-projet-auth-token";
const USER = { id: "alice", email: "alice@exemple.fr" };
const CREDENTIALS = { email: "alice@exemple.fr", password: "motdepasse" };

function session(expiresAt: number) {
  return {
    access_token: `jeton-${expiresAt}`,
    refresh_token: "renouvellement",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user: USER,
  };
}

const now = () => Math.floor(Date.now() / 1000);

/** Supabase Auth: opens or renews a session, creates an account, closes a session. */
async function supabaseAuth(input: RequestInfo | URL): Promise<Response> {
  const { pathname } = new URL(input instanceof Request ? input.url : input);
  if (pathname === "/auth/v1/token") return Response.json(session(now() + 3600));
  if (pathname === "/auth/v1/signup") return Response.json(USER);
  if (pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
  throw new Error(`Unexpected request: ${pathname}`);
}

interface SentCookie {
  name: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string | undefined;
  path: string | undefined;
  maxAge: number;
}

/** The cookies a response sets, as the browser reads them. */
function sentCookies(response: Response): SentCookie[] {
  return response.headers.getSetCookie().map((header) => {
    const [pair, ...rest] = header.split(/;\s*/);
    const attributes = new Map(
      rest.map((attribute) => {
        const [key, value = ""] = attribute.split("=");
        return [key.toLowerCase(), value] as const;
      }),
    );
    return {
      name: pair.slice(0, pair.indexOf("=")),
      httpOnly: attributes.has("httponly"),
      secure: attributes.has("secure"),
      sameSite: attributes.get("samesite")?.toLowerCase(),
      path: attributes.get("path"),
      maxAge: Number(attributes.get("max-age")),
    };
  });
}

/** Client of a Server Action, whose cookies go to `action.response`. */
async function actionClient() {
  const client = await createClient();
  if (!client) throw new Error("Supabase is not configured");
  return client;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://projet.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "cle-publique");
  vi.stubGlobal("fetch", vi.fn(supabaseAuth));
  action.response = new NextResponse();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe.each([
  { env: "production", secure: true },
  // http://localhost: a Secure cookie would be refused by some browsers, and nobody could sign in.
  { env: "development", secure: false },
])("cookies de session en $env (Secure : $secure)", ({ env, secure }) => {
  const protectedCookie = { httpOnly: true, secure, sameSite: "lax", path: "/" };

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", env);
  });

  it("à la connexion", async () => {
    // Arrange
    const supabase = await actionClient();

    // Act
    const { error } = await supabase.auth.signInWithPassword(CREDENTIALS);

    // Assert
    expect(error).toBeNull();
    const cookies = sentCookies(action.response);
    expect(cookies).toEqual([expect.objectContaining({ name: SESSION_COOKIE, ...protectedCookie })]);
    expect(cookies[0].maxAge).toBeGreaterThan(0);
  });

  it("à l'inscription, pour le secret PKCE du lien de confirmation", async () => {
    // Arrange
    const supabase = await actionClient();

    // Act
    const { error } = await supabase.auth.signUp(CREDENTIALS);

    // Assert
    expect(error).toBeNull();
    const cookies = sentCookies(action.response);
    expect(cookies.map(({ name }) => name)).toContain(`${SESSION_COOKIE}-code-verifier`);
    for (const cookie of cookies) expect(cookie).toMatchObject(protectedCookie);
  });

  it("quand le proxy rafraîchit une session expirée", async () => {
    // Arrange
    const expired = encodeURIComponent(JSON.stringify(session(now() - 60)));
    const request = new NextRequest("http://localhost/", {
      headers: { cookie: `${SESSION_COOKIE}=${expired}` },
    });

    // Act
    const response = await proxy(request);

    // Assert
    const cookies = sentCookies(response);
    expect(cookies).toEqual([expect.objectContaining({ name: SESSION_COOKIE, ...protectedCookie })]);
    expect(cookies[0].maxAge).toBeGreaterThan(0);
  });

  it("à la déconnexion, qui efface le cookie", async () => {
    // Arrange
    await (await actionClient()).auth.signInWithPassword(CREDENTIALS);

    // Act
    const { error } = await (await actionClient()).auth.signOut();

    // Assert
    expect(error).toBeNull();
    expect(sentCookies(action.response)).toEqual([
      { name: SESSION_COOKIE, ...protectedCookie, maxAge: 0 },
    ]);
  });
});
