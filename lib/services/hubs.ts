import "server-only";
import { hubPlacementSchema, hubSchema } from "@/lib/validation";
import { dbFailure, invalid, type Done } from "./result";
import { checkOwned, deleteRow, writeRow, type WriteMode } from "./rows";
import type { SignedIn } from "./session";

const MISSING = "Ce centre n'existe pas.";

/** Creates or renames a centre. Row level security keeps it inside the user's own sky. */
export async function saveHub(
  session: SignedIn,
  input: unknown,
  mode: WriteMode = "upsert",
): Promise<Done> {
  const parsed = hubSchema.safeParse(input);
  if (!parsed.success) return invalid("Ce centre n'est pas valide.", parsed.error);

  const { id, name, position } = parsed.data;
  return writeRow(session, "hubs", id, { name, position }, mode, MISSING);
}

/**
 * Stores where the centres sit after one has been dragged in the sky. The main
 * centre has no row of its own: its position goes to the user's sky settings.
 */
export async function placeHubs(session: SignedIn, input: unknown): Promise<Done> {
  const parsed = hubPlacementSchema.safeParse(input);
  if (!parsed.success) return invalid("Ces positions ne sont pas valides.", parsed.error);

  const hubIds = parsed.data.map(({ hubId }) => hubId).filter((hubId) => hubId !== "main");
  const owned = await checkOwned(session, "hubs", hubIds, "Un de ces centres n'existe pas.");
  if (!owned.ok) return owned;

  const { supabase, user } = session;
  const results = await Promise.all(
    parsed.data.map(({ hubId, x, y }) =>
      hubId === "main"
        ? supabase.from("sky_settings").upsert({ user_id: user.id, main_x: x, main_y: y })
        : supabase.from("hubs").update({ x, y }).eq("id", hubId).eq("user_id", user.id),
    ),
  );
  const failed = results.find((result) => result.error);
  return failed ? dbFailure(failed.error) : { ok: true };
}

/** Forgets every hand-made position: the constellations are arranged automatically again. */
export async function resetHubPlacement({ supabase, user }: SignedIn): Promise<Done> {
  const [hubs, settings] = await Promise.all([
    supabase.from("hubs").update({ x: null, y: null }).eq("user_id", user.id).not("x", "is", null),
    supabase.from("sky_settings").delete().eq("user_id", user.id),
  ]);
  const error = hubs.error ?? settings.error;
  return error ? dbFailure(error) : { ok: true };
}

/** Deletes a centre; its domains go back to the main centre (the database sets them free). */
export function deleteHub(session: SignedIn, input: unknown): Promise<Done> {
  return deleteRow(session, "hubs", input, "Ce centre n'est pas valide.", MISSING);
}
