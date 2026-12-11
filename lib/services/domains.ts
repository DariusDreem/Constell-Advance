import "server-only";
import { arrangementSchema, domainSchema } from "@/lib/validation";
import { dbFailure, invalid, type Done } from "./result";
import { checkOwned, deleteRow, writeRow, type WriteMode } from "./rows";
import type { SignedIn } from "./session";

const MISSING = "Ce domaine n'existe pas.";

/** Creates or updates a domain. Row level security keeps it inside the user's own sky. */
export async function saveDomain(
  session: SignedIn,
  input: unknown,
  mode: WriteMode = "upsert",
): Promise<Done> {
  const parsed = domainSchema.safeParse(input);
  if (!parsed.success) return invalid("Ce domaine n'est pas valide.", parsed.error);

  const { id, name, color, position, hubId } = parsed.data;
  const row = {
    name,
    color,
    position,
    // The column only exists once the hubs migration has run.
    ...(hubId === undefined ? {} : { hub_id: hubId }),
  };
  return writeRow(session, "domains", id, row, mode, MISSING);
}

/** Deletes a domain and, by cascade, the stars that belong to it. */
export function deleteDomain(session: SignedIn, input: unknown): Promise<Done> {
  return deleteRow(session, "domains", input, "Ce domaine n'est pas valide.", MISSING);
}

/**
 * Stores where the domains sit after a drag in the sidebar: their order and,
 * when they were dragged to another centre, their new centre.
 */
export async function arrangeDomains(session: SignedIn, input: unknown): Promise<Done> {
  const parsed = arrangementSchema.safeParse(input);
  if (!parsed.success) return invalid("Cet ordre n'est pas valide.", parsed.error);

  const ids = parsed.data.map(({ id }) => id);
  const owned = await checkOwned(session, "domains", ids, "Un de ces domaines n'existe pas.");
  if (!owned.ok) return owned;

  const { supabase, user } = session;
  const results = await Promise.all(
    parsed.data.map(({ id, position, hubId }) =>
      supabase
        .from("domains")
        // The centre column only exists once the hubs migration has run.
        .update({ position, ...(hubId === undefined ? {} : { hub_id: hubId }) })
        .eq("id", id)
        .eq("user_id", user.id),
    ),
  );
  const failed = results.find((result) => result.error);
  return failed ? dbFailure(failed.error) : { ok: true };
}
