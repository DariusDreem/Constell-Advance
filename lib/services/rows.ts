import "server-only";
import { idSchema } from "@/lib/validation";
import { dbFailure, fail, invalid, type Done } from "./result";
import type { SignedIn } from "./session";

/**
 * upsert: create or replace (what the site does, ids are made in the browser).
 * create: refuse an id that is already taken. update: refuse an id that does not exist.
 */
export type WriteMode = "upsert" | "create" | "update";

/** Writes one row of the user's sky, following `mode`. */
export async function writeRow(
  { supabase, user }: SignedIn,
  table: "domains" | "hubs",
  id: string,
  row: Record<string, unknown>,
  mode: WriteMode,
  missing: string,
): Promise<Done> {
  if (mode === "update") {
    const { data, error } = await supabase.from(table).update(row).eq("id", id).select("id");
    if (error) return dbFailure(error);
    return data.length > 0 ? { ok: true, created: false } : fail("not_found", missing);
  }
  const full = { ...row, id, user_id: user.id };
  const { error } =
    mode === "create"
      ? await supabase.from(table).insert(full)
      : await supabase.from(table).upsert(full);
  if (error) return dbFailure(error);
  return mode === "create" ? { ok: true, created: true } : { ok: true };
}

/** Deletes one row of the user's sky; `not_found` when there was nothing to delete. */
export async function deleteRow(
  { supabase }: SignedIn,
  table: "domains" | "hubs" | "stars",
  input: unknown,
  invalidMessage: string,
  missing: string,
): Promise<Done> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(invalidMessage, parsed.error);
  const { data, error } = await supabase.from(table).delete().eq("id", parsed.data).select("id");
  if (error) return dbFailure(error);
  return data.length > 0 ? { ok: true } : fail("not_found", missing);
}
