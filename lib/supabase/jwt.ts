import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AccountUser } from "@/lib/constellation/types";

/*
 * Checks a Supabase access token before the server trusts anything in it,
 * for the API (bearer token), the site (session cookie) and the proxy:
 * - algorithm: ES256 only, the one of the project's ECC P-256 signing key;
 *   "none", HS256 or any other algorithm is refused before any key is looked up;
 * - signature: against the project's public keys (JWKS), found by `kid`;
 * - claims: `iss` is the project's Auth server, `aud` is "authenticated",
 *   `exp` is present and not passed, `sub`, `role` and `session_id` are present;
 * - lifetime: `iat` is present, not in the future, and the token was issued
 *   for one hour at most (`exp - iat`). Supabase sets the lifetime; the server
 *   refuses a longer one, so a token stays short-lived even if the setting of
 *   the project is raised by mistake. A token cannot be withdrawn once issued:
 *   its short life is what limits a stolen one.
 * The public keys are fetched from Supabase, kept 10 minutes, and fetched
 * again when a token names a key not seen yet (rotation of the signing key).
 */

/** The only algorithm accepted. */
export const TOKEN_ALGORITHMS = ["ES256"];
/** Audience and role of a signed-in user's access token. */
export const TOKEN_AUDIENCE = "authenticated";
/** Longest life accepted for an access token, in seconds: Supabase's default. */
export const MAX_TOKEN_LIFETIME = 3600;
/** Clock difference allowed between Supabase and this server, in seconds. */
export const CLOCK_SKEW = 60;

export interface TokenIssuer {
  /** Expected `iss`: the Auth server of the project. */
  issuer: string;
  /** Public keys of the project. */
  keys: JWTVerifyGetKey;
}

export type TokenCheck =
  | { ok: true; user: AccountUser; sessionId: string }
  /** The token is refused; `rule` says which check failed (a jose error code, or the claim). */
  | { ok: false; reason: "invalid"; rule: string }
  /** The keys could not be fetched: Supabase does not answer, the token is not at fault. */
  | { ok: false; reason: "unavailable" };

const issuers = new Map<string, TokenIssuer>();

/** The Auth server of a Supabase project, from its URL. Its keys are fetched once per server. */
export function tokenIssuer(projectUrl: string): TokenIssuer {
  const issuer = `${projectUrl.replace(/\/+$/, "")}/auth/v1`;
  let found = issuers.get(issuer);
  if (!found) {
    found = { issuer, keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) };
    issuers.set(issuer, found);
  }
  return found;
}

/** The check a refused token failed: "claim:iss", "claim:exp"…, else jose's error code. */
function failedRule(error: errors.JOSEError): string {
  if (error instanceof errors.JWTClaimValidationFailed || error instanceof errors.JWTExpired) {
    return `claim:${error.claim}`;
  }
  return error.code;
}

/** True when the error comes from fetching the keys, not from the token. */
function keysUnavailable(error: unknown): boolean {
  if (!(error instanceof errors.JOSEError)) return true;
  return (
    error instanceof errors.JWKSTimeout ||
    error instanceof errors.JWKSInvalid ||
    error.code === errors.JOSEError.code
  );
}

/** Verifies `token` as an access token of `issuer`: algorithm, signature, then claims. */
export async function verifyAccessToken(token: string, { issuer, keys }: TokenIssuer): Promise<TokenCheck> {
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: TOKEN_ALGORITHMS,
      issuer,
      audience: TOKEN_AUDIENCE,
      requiredClaims: ["exp", "iat", "sub", "role", "session_id"],
    });
    const { sub, role, session_id: sessionId, email, iat, exp } = payload;
    // jose has checked that both are numbers and that `exp` is not passed.
    if ((iat as number) > Math.floor(Date.now() / 1000) + CLOCK_SKEW) {
      return { ok: false, reason: "invalid", rule: "claim:iat" };
    }
    if ((exp as number) - (iat as number) > MAX_TOKEN_LIFETIME) {
      return { ok: false, reason: "invalid", rule: "claim:lifetime" };
    }
    if (role !== TOKEN_AUDIENCE) return { ok: false, reason: "invalid", rule: "claim:role" };
    if (typeof sub !== "string") return { ok: false, reason: "invalid", rule: "claim:sub" };
    if (typeof sessionId !== "string") return { ok: false, reason: "invalid", rule: "claim:session_id" };
    return { ok: true, user: { id: sub, email: typeof email === "string" ? email : "" }, sessionId };
  } catch (error) {
    if (keysUnavailable(error)) return { ok: false, reason: "unavailable" };
    return { ok: false, reason: "invalid", rule: failedRule(error as errors.JOSEError) };
  }
}
