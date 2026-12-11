import "server-only";
import { fail, type Done } from "./result";
import type { SignedIn } from "./session";

const LOGOUT_UNAVAILABLE = "Le service de connexion ne répond pas : la session n'a pas pu être fermée.";

/**
 * Closes the Supabase session of the caller: its refresh token stops working,
 * so no new access token can be obtained from it. `accessToken` is the bearer
 * token of an API call; without it, the session of the site's cookie is
 * closed (and its cookies cleared). Only this session is closed ("local"):
 * the user's other devices stay signed in.
 *
 * The access token itself stays valid until its `exp`, one hour at most
 * (lib/supabase/jwt.ts): a JWT is checked by its signature, not looked up.
 */
export async function closeSession({ supabase }: SignedIn, accessToken: string | null): Promise<Done> {
  const { error } = accessToken
    ? await supabase.auth.admin.signOut(accessToken, "local")
    : await supabase.auth.signOut({ scope: "local" });
  if (!error) return { ok: true };
  // Supabase no longer knows the session: it is already closed, which is what was asked.
  if (error.status === 401 || error.status === 403 || error.status === 404) return { ok: true };
  return fail("unavailable", LOGOUT_UNAVAILABLE);
}
