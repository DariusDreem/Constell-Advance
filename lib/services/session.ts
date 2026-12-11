import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NOT_CONFIGURED } from "@/lib/actions/types";
import type { AccountUser } from "@/lib/constellation/types";
import { isScope, SCOPES, type Scope } from "@/lib/security/scopes";
import { createClient, createTokenClient, verifySession, type SessionCheck } from "@/lib/supabase/server";
import { dbFailure, fail, SESSION_EXPIRED, type Done, type Failure } from "./result";

/** A Supabase client acting as one signed-in user: row level security does the rest. */
export interface SignedIn {
  supabase: SupabaseClient;
  user: AccountUser;
  /** What the session may do. The database checks it again (migration 0004). */
  scopes: Scope[];
}

export type Session = ({ ok: true } & SignedIn) | Failure;
export type Scopes = { ok: true; scopes: Scope[] } | Failure;

export const SCOPES_UNKNOWN = "Les droits de cette session n'ont pas pu être vérifiés. Réessaie dans un instant.";
export const AUTH_UNAVAILABLE = "Le service de connexion ne répond pas. Réessaie dans un instant.";

/** Errors of a table that does not exist yet: migration 0004 was not run. */
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

/**
 * Scopes of a Supabase session: its row in token_scopes, or every scope when it
 * has none (the site's sessions, tokens asked with every scope). Before
 * migration 0004 no session can be restricted, so every session has them all.
 * Any other error refuses the request: the scope is never guessed.
 */
export async function sessionScopes(supabase: SupabaseClient, sessionId: string | null): Promise<Scopes> {
  if (!sessionId) return { ok: true, scopes: [...SCOPES] };
  const { data, error } = await supabase
    .from("token_scopes")
    .select("scopes")
    .eq("session_id", sessionId)
    .maybeSingle<{ scopes: string[] }>();
  if (error) {
    if (error.code && MISSING_TABLE.has(error.code)) return { ok: true, scopes: [...SCOPES] };
    return fail("unavailable", SCOPES_UNKNOWN);
  }
  return { ok: true, scopes: data ? data.scopes.filter(isScope) : [...SCOPES] };
}

/**
 * The signed-in session, once its token is verified. A refused token is a 401;
 * keys that cannot be fetched from Supabase are a 503, not the client's fault.
 */
async function signedIn(supabase: SupabaseClient, verified: SessionCheck, refused: string): Promise<Session> {
  if (!verified.ok) {
    return verified.reason === "unavailable" ? fail("unavailable", AUTH_UNAVAILABLE) : fail("unauthenticated", refused);
  }
  const scopes = await sessionScopes(supabase, verified.sessionId);
  if (!scopes.ok) return scopes;
  return { ok: true, supabase, user: verified.user, scopes: scopes.scopes };
}

/** The user signed in on the site (session cookie). Every Server Action starts here. */
export async function requireUser(): Promise<Session> {
  const supabase = await createClient();
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  return signedIn(supabase, await verifySession(supabase), SESSION_EXPIRED);
}

/** The user an API access token belongs to, once its algorithm, signature and claims are checked. */
export async function userFromToken(accessToken: string): Promise<Session> {
  const supabase = createTokenClient(accessToken);
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  return signedIn(supabase, await verifySession(supabase, accessToken), "Ce jeton est invalide ou expiré.");
}

/**
 * Claim `session_id` of a token Supabase has just issued in this request.
 * Read without checking the signature, since it comes straight from Supabase;
 * the database checks it anyway before recording anything for it.
 */
export function issuedSessionId(accessToken: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as unknown;
    const sessionId = (payload as { session_id?: unknown } | null)?.session_id;
    return typeof sessionId === "string" ? sessionId : null;
  } catch {
    return null;
  }
}

/**
 * Limits the session of a token just issued to `scopes`, for good: the row is
 * written once, and nobody can change or delete it afterwards (migration 0004).
 */
export async function restrictToken(accessToken: string, userId: string, scopes: Scope[]): Promise<Done> {
  const supabase = createTokenClient(accessToken);
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  const sessionId = issuedSessionId(accessToken);
  if (!sessionId) return fail("failed", "Ce jeton ne nomme pas sa session.");
  const { error } = await supabase
    .from("token_scopes")
    .insert({ session_id: sessionId, user_id: userId, scopes });
  return error ? dbFailure(error) : { ok: true };
}

/** Scopes of the session of a token just issued (a refreshed token keeps those of its session). */
export async function tokenScopes(accessToken: string): Promise<Scopes> {
  const supabase = createTokenClient(accessToken);
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  return sessionScopes(supabase, issuedSessionId(accessToken));
}
