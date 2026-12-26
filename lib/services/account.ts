import "server-only";
import { NOT_CONFIGURED } from "@/lib/actions/types";
import { createTokenClient } from "@/lib/supabase/server";
import { passwordSchema } from "@/lib/validation";
import { closeSession } from "./logout";
import { dbFailure, fail, type Done } from "./result";
import { AUTH_UNAVAILABLE, type SignedIn } from "./session";

export const WRONG_PASSWORD = "Mot de passe incorrect : rien n'a été supprimé.";
export const TOO_MANY_ATTEMPTS = "Trop de tentatives : réessaie plus tard. Rien n'a été supprimé.";
export const DELETE_FAILED = "La suppression a échoué. Réessaie dans un instant.";

/**
 * Checks that whoever asks knows the password of the account: an open session
 * left on a shared computer is not enough to delete it. Supabase Auth checks
 * it by signing in, on a client of its own that leaves the site's cookie
 * alone; the session this opens is closed at once.
 */
async function checkPassword({ user }: SignedIn, input: unknown): Promise<Done> {
  const password = passwordSchema.safeParse(input);
  if (!password.success) return fail("forbidden", WRONG_PASSWORD);
  const supabase = createTokenClient();
  if (!supabase) return fail("unavailable", NOT_CONFIGURED);

  const { data, error } = await supabase.auth.signInWithPassword({ email: user.email, password: password.data });
  if (error?.status === 429) return fail("unavailable", TOO_MANY_ATTEMPTS);
  // No status: the request never got an answer.
  if (error && (!error.status || error.status >= 500)) return fail("unavailable", AUTH_UNAVAILABLE);
  if (error) return fail("forbidden", WRONG_PASSWORD);
  await supabase.auth.signOut({ scope: "local" });
  // The email of the token could have moved to another account since it was issued.
  return data.user?.id === user.id ? { ok: true } : fail("forbidden", WRONG_PASSWORD);
}

/**
 * Deletes the account of the session, for good, once its password is checked.
 * The database function (migration 0005) takes no account: it deletes the one
 * of the session's token, and every row of its sky goes with it. The site's
 * cookies are then cleared.
 */
export async function deleteOwnAccount(session: SignedIn, password: unknown): Promise<Done> {
  const checked = await checkPassword(session, password);
  if (!checked.ok) return checked;

  const { error } = await session.supabase.rpc("delete_account");
  if (error) {
    const failure = dbFailure(error);
    return failure.kind === "unavailable" ? failure : fail("failed", DELETE_FAILED);
  }
  // The account is gone, and its sessions with it: whatever Supabase answers
  // here, the cookies of this browser are cleared first (scope "local").
  await closeSession(session, null);
  return { ok: true };
}
