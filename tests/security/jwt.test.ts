import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWK,
  type JWTPayload,
} from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { tokenIssuer, verifyAccessToken, type TokenIssuer } from "../../lib/supabase/jwt";
import { getSessionUser, verifySession } from "../../lib/supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

/*
 * lib/supabase/jwt.ts decides whether a token is trusted. These tests sign
 * real tokens with real keys (ECDSA P-256, as the project's signing key) and
 * check each rule: algorithm, signature, iss, aud, exp and the other claims.
 */

const PROJECT = "https://projet.supabase.co";
const ISSUER = `${PROJECT}/auth/v1`;
const KID = "cle-du-projet";
const USER_ID = "a1ce0000-0000-4000-8000-000000000001";
const SESSION_ID = "5e550000-0000-4000-8000-000000000001";

let projectKey: CryptoKey;
let publicJwk: JWK;
let issuer: TokenIssuer;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  projectKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: KID, alg: "ES256", use: "sig" };
  issuer = { issuer: ISSUER, keys: createLocalJWKSet({ keys: [publicJwk] }) };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The claims of an access token Supabase Auth issues to a signed-in user. */
function claims(extra: JWTPayload = {}): JWTPayload {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: ISSUER,
    aud: "authenticated",
    sub: USER_ID,
    role: "authenticated",
    email: "alice@example.com",
    session_id: SESSION_ID,
    iat: now,
    exp: now + 3600,
    ...extra,
  };
}

/** Signs `payload` with the project's key, or with `key` and `alg` when given. */
function sign(payload: JWTPayload, { key = projectKey, alg = "ES256", kid = KID } = {}) {
  return new SignJWT(payload).setProtectedHeader({ alg, kid, typ: "JWT" }).sign(key as never);
}

/** Drops a claim from the payload. */
function without(name: string): JWTPayload {
  const payload = claims();
  delete payload[name];
  return payload;
}

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("verifyAccessToken : jeton accepté", () => {
  it("accepte un jeton ES256 signé par la clé du projet, avec ses claims", async () => {
    // Act
    const check = await verifyAccessToken(await sign(claims()), issuer);

    // Assert
    expect(check).toEqual({
      ok: true,
      user: { id: USER_ID, email: "alice@example.com" },
      sessionId: SESSION_ID,
    });
  });

  it("accepte un aud donné sous forme de liste qui contient authenticated", async () => {
    // Act
    const check = await verifyAccessToken(await sign(claims({ aud: ["authenticated"] })), issuer);

    // Assert
    expect(check.ok).toBe(true);
  });
});

describe("verifyAccessToken : algorithme imposé (ES256)", () => {
  it("refuse un jeton HS256, même signé avec un secret qui porte le kid du projet", async () => {
    // Arrange
    const secret = new TextEncoder().encode("secret-partage-de-32-octets-au-moins!");

    // Act
    const check = await verifyAccessToken(await sign(claims(), { key: secret as never, alg: "HS256" }), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule: "ERR_JOSE_ALG_NOT_ALLOWED" });
  });

  it("refuse un jeton RS256, même avec une signature RSA valide", async () => {
    // Arrange
    const rsa = await generateKeyPair("RS256");

    // Act
    const check = await verifyAccessToken(await sign(claims(), { key: rsa.privateKey, alg: "RS256" }), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule: "ERR_JOSE_ALG_NOT_ALLOWED" });
  });

  it("refuse un jeton sans signature (alg none)", async () => {
    // Arrange
    const unsigned = `${part({ alg: "none", typ: "JWT" })}.${part(claims())}.`;

    // Act
    const check = await verifyAccessToken(unsigned, issuer);

    // Assert
    expect(check).toMatchObject({ ok: false, reason: "invalid" });
    expect(check).not.toHaveProperty("user");
  });
});

describe("verifyAccessToken : signature", () => {
  it("refuse un jeton signé par une autre clé P-256 qui se fait passer pour celle du projet", async () => {
    // Arrange
    const forger = await generateKeyPair("ES256");

    // Act
    const check = await verifyAccessToken(await sign(claims(), { key: forger.privateKey }), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" });
  });

  it("refuse un jeton dont le contenu a été modifié après la signature", async () => {
    // Arrange: same signature, another user in the payload.
    const [header, , signature] = (await sign(claims())).split(".");
    const tampered = `${header}.${part(claims({ sub: "b0b00000-0000-4000-8000-000000000002" }))}.${signature}`;

    // Act
    const check = await verifyAccessToken(tampered, issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" });
  });

  it("refuse un jeton qui nomme une clé inconnue du projet", async () => {
    // Act
    const check = await verifyAccessToken(await sign(claims(), { kid: "cle-inconnue" }), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule: "ERR_JWKS_NO_MATCHING_KEY" });
  });

  it("refuse ce qui n'est pas un JWT", async () => {
    expect(await verifyAccessToken("pas-un-jeton", issuer)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await verifyAccessToken("", issuer)).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("verifyAccessToken : claims", () => {
  it.each([
    ["iss d'un autre projet", claims({ iss: "https://autre-projet.supabase.co/auth/v1" }), "claim:iss"],
    ["iss absent", without("iss"), "claim:iss"],
    ["aud anon (clé publique, pas un utilisateur)", claims({ aud: "anon" }), "claim:aud"],
    ["aud absent", without("aud"), "claim:aud"],
    ["exp passé", claims({ iat: 1_700_000_000, exp: 1_700_003_600 }), "claim:exp"],
    ["exp absent", without("exp"), "claim:exp"],
    ["sub absent", without("sub"), "claim:sub"],
    ["role anon", claims({ role: "anon" }), "claim:role"],
    ["role service_role", claims({ role: "service_role" }), "claim:role"],
    ["session_id absent", without("session_id"), "claim:session_id"],
  ])("refuse un jeton : %s", async (_case, payload, rule) => {
    // Act
    const check = await verifyAccessToken(await sign(payload), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule });
  });
});

describe("verifyAccessToken : durée de vie", () => {
  const now = () => Math.floor(Date.now() / 1000);

  it("accepte un jeton émis pour une heure, la durée par défaut de Supabase", async () => {
    // Act
    const check = await verifyAccessToken(await sign(claims({ iat: now(), exp: now() + 3600 })), issuer);

    // Assert
    expect(check).toMatchObject({ ok: true });
  });

  it("tolère une horloge de Supabase un peu en avance (une minute au plus)", async () => {
    // Act
    const check = await verifyAccessToken(await sign(claims({ iat: now() + 30, exp: now() + 30 + 3600 })), issuer);

    // Assert
    expect(check).toMatchObject({ ok: true });
  });

  it.each([
    ["émis pour une heure et une seconde", () => claims({ iat: now(), exp: now() + 3601 }), "claim:lifetime"],
    ["émis pour un an, même tout juste émis", () => claims({ iat: now(), exp: now() + 365 * 24 * 3600 }), "claim:lifetime"],
    ["émis il y a deux heures pour trois heures", () => claims({ iat: now() - 7200, exp: now() + 3600 }), "claim:lifetime"],
    ["iat absent : sa durée de vie est inconnue", () => without("iat"), "claim:iat"],
    ["iat dans le futur, au-delà d'une minute", () => claims({ iat: now() + 120, exp: now() + 120 + 3600 }), "claim:iat"],
  ])("refuse un jeton %s", async (_case, payload, rule) => {
    // Act
    const check = await verifyAccessToken(await sign(payload()), issuer);

    // Assert
    expect(check).toEqual({ ok: false, reason: "invalid", rule });
  });
});

describe("verifyAccessToken : clés indisponibles", () => {
  it.each([
    ["le réseau ne répond pas", new TypeError("fetch failed")],
    ["Supabase met trop de temps", new errors.JWKSTimeout()],
    ["Supabase renvoie une erreur", new errors.JOSEError("Expected 200 OK from the JSON Web Key Set HTTP response")],
    ["la réponse n'est pas une JWKS", new errors.JWKSInvalid()],
  ])("répond « indisponible » quand %s, sans accuser le jeton", async (_case, failure) => {
    // Arrange
    const down: TokenIssuer = { issuer: ISSUER, keys: async () => Promise.reject(failure) };

    // Act
    const check = await verifyAccessToken(await sign(claims()), down);

    // Assert
    expect(check).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("tokenIssuer : serveur Auth du projet", () => {
  it("attend l'iss du projet et lit ses clés publiques à l'adresse JWKS de Supabase", async () => {
    // Arrange
    const fetch = vi.fn(async () => Response.json({ keys: [publicJwk] }));
    vi.stubGlobal("fetch", fetch);
    const remote = tokenIssuer("https://projet.supabase.co/");

    // Act
    const check = await verifyAccessToken(await sign(claims()), remote);

    // Assert
    expect(remote.issuer).toBe(ISSUER);
    expect(check.ok).toBe(true);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe(`${ISSUER}/.well-known/jwks.json`);
  });

  it("garde les clés d'un projet pour les jetons suivants", async () => {
    // Act
    const first = tokenIssuer(PROJECT);
    const second = tokenIssuer(`${PROJECT}/`);

    // Assert
    expect(second).toBe(first);
  });
});

describe("verifySession : jeton de l'API ou cookie du site", () => {
  function client(accessToken: string | null) {
    const getSession = vi.fn(async () => ({
      data: { session: accessToken ? { access_token: accessToken } : null },
    }));
    return { getSession, supabase: { auth: { getSession } } as unknown as SupabaseClient };
  }

  function configure() {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://session.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "cle-publique");
    vi.stubGlobal("fetch", async () => Response.json({ keys: [publicJwk] }));
  }

  const sessionClaims = () => claims({ iss: "https://session.supabase.co/auth/v1" });

  it("vérifie le jeton Bearer quand il est donné, sans lire le cookie", async () => {
    // Arrange
    configure();
    const { supabase, getSession } = client(null);

    // Act
    const check = await verifySession(supabase, await sign(sessionClaims()));

    // Assert
    expect(check).toMatchObject({ ok: true, sessionId: SESSION_ID });
    expect(getSession).not.toHaveBeenCalled();
  });

  it("vérifie le jeton de la session du site sinon", async () => {
    // Arrange
    configure();
    const { supabase, getSession } = client(await sign(sessionClaims()));

    // Act
    const user = await getSessionUser(supabase);

    // Assert
    expect(user).toEqual({ id: USER_ID, email: "alice@example.com" });
    expect(getSession).toHaveBeenCalledOnce();
  });

  it("ne fait pas confiance au cookie : un jeton du cookie mal signé est refusé", async () => {
    // Arrange
    configure();
    const forger = await generateKeyPair("ES256");
    const { supabase } = client(await sign(sessionClaims(), { key: forger.privateKey }));

    // Act
    const user = await getSessionUser(supabase);

    // Assert
    expect(user).toBeNull();
  });

  it("répond « absent » sans session, ou quand Supabase n'est pas configuré", async () => {
    // Arrange
    configure();
    const { supabase } = client(null);

    // Act
    const noSession = await verifySession(supabase);
    vi.unstubAllEnvs();
    const notConfigured = await verifySession(supabase, "jeton");

    // Assert
    expect(noSession).toEqual({ ok: false, reason: "missing" });
    expect(notConfigured).toEqual({ ok: false, reason: "missing" });
  });
});
