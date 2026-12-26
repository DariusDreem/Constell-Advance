import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_POLICY } from "../../lib/security/csp";

/*
 * proxy.ts runs before every page and API route: it sends the
 * Content-Security-Policy with a fresh nonce, refreshes the Supabase session
 * and sends away whoever asks for a page that is not meant for them (/login
 * once signed in, /compte before). Supabase is replaced; what is tested is
 * what the proxy hands to Next.js and the browser.
 */

type CookieList = { name: string; value: string; options: object }[];
type CookieMethods = {
  getAll: () => { name: string; value: string }[];
  setAll: (list: CookieList, headers: Record<string, string>) => void;
};

const supabase = vi.hoisted(() => ({
  env: { url: "https://projet.supabase.co", key: "cle-publique" } as { url: string; key: string } | null,
  /** Access token of the cookie session, or null without a session. */
  token: null as string | null,
  refreshed: [] as CookieList,
  createServerClient: vi.fn(),
}));

vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnv: () => supabase.env }));
// The token check itself is tested in tests/security/jwt.test.ts: here a token is valid or not.
vi.mock("@/lib/supabase/jwt", () => ({
  tokenIssuer: (url: string) => ({ issuer: `${url}/auth/v1` }),
  verifyAccessToken: async (token: string) =>
    token === "jeton-valide"
      ? { ok: true, user: { id: "alice", email: "" }, sessionId: "session" }
      : { ok: false, reason: "invalid", rule: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" },
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: supabase.createServerClient }));

const { proxy } = await import("../../proxy");

function visit(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`http://localhost${path}`, { headers }));
}

/** The policy the proxy put on the request, for Next.js to find the nonce in. */
function forwardedPolicy(response: Response): string | null {
  return response.headers.get("x-middleware-request-content-security-policy");
}

function nonceOf(policy: string | null): string | undefined {
  return policy?.match(/'nonce-([^']+)'/)?.[1];
}

beforeEach(() => {
  vi.clearAllMocks();
  supabase.env = { url: "https://projet.supabase.co", key: "cle-publique" };
  supabase.token = null;
  supabase.refreshed = [];
  supabase.createServerClient.mockImplementation(
    (_url: string, _key: string, { cookies }: { cookies: CookieMethods }) => ({
      auth: {
        getSession: async () => {
          if (supabase.refreshed.length > 0) {
            cookies.setAll(supabase.refreshed, { "Cache-Control": "private, no-store" });
          }
          return { data: { session: supabase.token ? { access_token: supabase.token } : null } };
        },
      },
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Content-Security-Policy des pages", () => {
  it("envoie la même politique au navigateur et à Next.js, avec un nonce", async () => {
    // Act
    const response = await visit("/");

    // Assert
    const policy = response.headers.get("content-security-policy");
    expect(policy).toContain("'strict-dynamic'");
    expect(nonceOf(policy)).toBeDefined();
    expect(forwardedPolicy(response)).toBe(policy);
    expect(response.headers.get("reporting-endpoints")).toBe('csp="/api/csp-report"');
  });

  it("change de nonce à chaque requête", async () => {
    // Act
    const first = await visit("/");
    const second = await visit("/");

    // Assert
    const nonces = [first, second].map((response) =>
      nonceOf(response.headers.get("content-security-policy")),
    );
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  it("n'autorise eval qu'en développement", async () => {
    // Act
    const production = await visit("/login");
    vi.stubEnv("NODE_ENV", "development");
    const development = await visit("/login");

    // Assert
    expect(production.headers.get("content-security-policy")).not.toContain("'unsafe-eval'");
    expect(development.headers.get("content-security-policy")).toContain("'unsafe-eval'");
  });

  it("protège aussi les pages en mode démo, sans Supabase", async () => {
    // Arrange
    supabase.env = null;

    // Act
    const response = await visit("/");

    // Assert
    expect(nonceOf(response.headers.get("content-security-policy"))).toBeDefined();
    expect(supabase.createServerClient).not.toHaveBeenCalled();
  });
});

describe("Content-Security-Policy de l'API", () => {
  it("donne aux réponses JSON une politique qui ne charge rien", async () => {
    // Act
    const response = await visit("/api/v1/sky");

    // Assert
    expect(response.headers.get("content-security-policy")).toBe(API_POLICY);
  });

  it("laisse la page Swagger envoyer sa propre politique", async () => {
    // Act
    const response = await visit("/api/docs");

    // Assert
    expect(response.headers.get("content-security-policy")).toBeNull();
    expect(forwardedPolicy(response)).toBeNull();
  });

  it("ne touche pas à la session pour un rapport de violation", async () => {
    // Act
    const response = await visit("/api/csp-report");

    // Assert
    expect(response.headers.get("content-security-policy")).toBe(API_POLICY);
    expect(supabase.createServerClient).not.toHaveBeenCalled();
  });
});

describe("session Supabase", () => {
  it("renvoie au navigateur les cookies rafraîchis et les passe à la page", async () => {
    // Arrange
    supabase.refreshed = [{ name: "sb-auth", value: "nouveau", options: { httpOnly: true } }];

    // Act
    const response = await visit("/", { cookie: "sb-auth=ancien" });

    // Assert
    expect(response.cookies.get("sb-auth")?.value).toBe("nouveau");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-middleware-request-cookie")).toContain("sb-auth=nouveau");
  });

  it.each(["/login", "/register"])("envoie un utilisateur connecté de %s vers son ciel", async (path) => {
    // Arrange
    supabase.token = "jeton-valide";
    supabase.refreshed = [{ name: "sb-auth", value: "nouveau", options: {} }];

    // Act
    const response = await visit(path);

    // Assert
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/");
    expect(response.cookies.get("sb-auth")?.value).toBe("nouveau");
  });

  it("ne tient pas pour connecté un cookie dont le jeton est refusé par la vérification", async () => {
    // Arrange
    supabase.token = "jeton-forge";

    // Act
    const response = await visit("/login");

    // Assert
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it.each([
    ["un visiteur de /compte vers la connexion", null, "/compte", "/login"],
    ["un jeton refusé de /compte vers la connexion", "jeton-forge", "/compte", "/login"],
    ["un utilisateur connecté de /compte/supprime vers son compte", "jeton-valide", "/compte/supprime", "/compte"],
  ])("envoie %s", async (_label, token, path, destination) => {
    // Arrange
    supabase.token = token;

    // Act
    const response = await visit(path);

    // Assert
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`http://localhost${destination}`);
  });

  it.each([
    ["/compte à un utilisateur connecté", "jeton-valide", "/compte"],
    ["/compte/supprime à un visiteur", null, "/compte/supprime"],
    ["/confidentialite à un visiteur", null, "/confidentialite"],
    ["/confidentialite à un utilisateur connecté", "jeton-valide", "/confidentialite"],
  ])("montre %s", async (_label, token, path) => {
    // Arrange
    supabase.token = token;

    // Act
    const response = await visit(path);

    // Assert
    expect(response.headers.get("location")).toBeNull();
  });

  it("montre /compte sur un site sans comptes, comme la page de connexion", async () => {
    // Arrange
    supabase.env = null;

    // Act
    const response = await visit("/compte");

    // Assert
    expect(response.headers.get("location")).toBeNull();
  });

  it("laisse un visiteur sur la page de connexion", async () => {
    // Act
    const response = await visit("/login");

    // Assert
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
