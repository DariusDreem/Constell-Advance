import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NOT_CONFIGURED } from "@/lib/actions/types";
import type { AccountUser } from "@/lib/constellation/types";
import { createClient, createTokenClient, getSessionUser } from "@/lib/supabase/server";
import { fail, SESSION_EXPIRED, type Failure } from "./result";

/** A Supabase client acting as one signed-in user: row level security does the rest. */
export interface SignedIn {
  supabase: SupabaseClient;
  user: AccountUser;
}

export type Session = ({ ok: true } & SignedIn) | Failure;

/** The user signed in on the site (session cookie). Every Server Action starts here. */
export async function requireUser(): Promise<Session> {
  const supabase = await createClient();
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  const user = await getSessionUser(supabase);
  if (!user) return fail("unauthenticated", SESSION_EXPIRED);
  return { ok: true, supabase, user };
}

/** The user an API access token belongs to, once its signature and expiry are checked. */
export async function userFromToken(accessToken: string): Promise<Session> {
  const supabase = createTokenClient(accessToken);
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);
  const user = await getSessionUser(supabase, accessToken);
  if (!user) return fail("unauthenticated", "Ce jeton est invalide ou expiré.");
  return { ok: true, supabase, user };
}
