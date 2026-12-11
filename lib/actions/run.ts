import "server-only";
import { READ_ONLY_SESSION, type Done } from "@/lib/services/result";
import { requireUser, type SignedIn } from "@/lib/services/session";
import type { ActionResult } from "./types";

/**
 * Runs a write for the user signed in on the site and keeps only what the
 * browser needs: success, or the message to show. Every action writes, so the
 * session must have the scope sky:write (a site session has every scope).
 * `idempotent`: deleting something that is already gone counts as a success.
 */
export async function runAction(
  task: (session: SignedIn) => Promise<Done>,
  { idempotent = false }: { idempotent?: boolean } = {},
): Promise<ActionResult> {
  const session = await requireUser();
  if (!session.ok) return { ok: false, error: session.error };
  if (!session.scopes.includes("sky:write")) return { ok: false, error: READ_ONLY_SESSION };
  const result = await task(session);
  if (result.ok || (idempotent && result.kind === "not_found")) return { ok: true };
  return { ok: false, error: result.error };
}
