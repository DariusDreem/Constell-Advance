import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { AccountUser } from "@/lib/constellation/types";
import { sessionCookieOptions } from "./cookies";
import { getSupabaseEnv } from "./env";
import { tokenIssuer, verifyAccessToken, type TokenCheck } from "./jwt";

/** Supabase client bound to the request cookies, or null when Supabase is not configured. */
export async function createClient(): Promise<SupabaseClient | null> {
  const env = getSupabaseEnv();
  if (!env) return null;
  const store = await cookies();
  return createServerClient(env.url, env.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/**
 * Supabase client for one API call, authenticated by a bearer token instead of
 * cookies: row level security sees the token's user. Nothing is stored or refreshed.
 */
export function createTokenClient(accessToken?: string): SupabaseClient | null {
  const env = getSupabaseEnv();
  if (!env) return null;
  return createSupabaseClient(env.url, env.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  });
}

/**
 * What the session token says once verified (lib/supabase/jwt.ts): whose it is,
 * and which Supabase session it belongs to (claim `session_id`, kept when the
 * token is refreshed, so its scopes are too). `missing`: no token was sent.
 */
export type SessionCheck = TokenCheck | { ok: false; reason: "missing" };

/**
 * Verifies the session token: `accessToken` when given (API calls with a
 * bearer token), else the token of the cookie session, refreshed by Supabase
 * when it has expired. Nothing in a token is trusted before this check.
 */
export async function verifySession(
  supabase: SupabaseClient,
  accessToken?: string,
): Promise<SessionCheck> {
  const env = getSupabaseEnv();
  let token = accessToken;
  if (token === undefined) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  }
  if (!env || !token) return { ok: false, reason: "missing" };
  return verifyAccessToken(token, tokenIssuer(env.url));
}

/** Signed-in user of the verified session token (see verifySession). */
export async function getSessionUser(
  supabase: SupabaseClient,
  accessToken?: string,
): Promise<AccountUser | null> {
  const verified = await verifySession(supabase, accessToken);
  return verified.ok ? verified.user : null;
}
