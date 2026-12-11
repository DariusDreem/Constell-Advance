import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { AccountUser } from "@/lib/constellation/types";
import { getSupabaseEnv } from "./env";

/** Supabase client bound to the request cookies, or null when Supabase is not configured. */
export async function createClient(): Promise<SupabaseClient | null> {
  const env = getSupabaseEnv();
  if (!env) return null;
  const store = await cookies();
  return createServerClient(env.url, env.key, {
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

/** What a verified session token says: whose it is, and which Supabase session it belongs to. */
export interface VerifiedSession {
  user: AccountUser;
  /** Claim `session_id`: kept when the token is refreshed, so its scopes are too. */
  sessionId: string | null;
}

/**
 * Session taken from the verified session token: the cookie session, or
 * `accessToken` when given (API calls with a bearer token).
 */
export async function verifySession(
  supabase: SupabaseClient,
  accessToken?: string,
): Promise<VerifiedSession | null> {
  const { data } = await supabase.auth.getClaims(accessToken);
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return {
    user: { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" },
    sessionId: typeof claims.session_id === "string" ? claims.session_id : null,
  };
}

/** Signed-in user of the verified session token (see verifySession). */
export async function getSessionUser(
  supabase: SupabaseClient,
  accessToken?: string,
): Promise<AccountUser | null> {
  return (await verifySession(supabase, accessToken))?.user ?? null;
}
