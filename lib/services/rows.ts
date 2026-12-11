import "server-only";
import { idSchema } from "@/lib/validation";
import { dbFailure, fail, invalid, type Done } from "./result";
import type { SignedIn } from "./session";

/*
 * Ownership is checked twice. Every query names the user as well as the row
 * (`user_id`), and row level security applies the same rule in the database:
 * a policy dropped or loosened by mistake would still not open another user's
 * sky, and neither would a client that bypasses the policies.
 */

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
    const { data, error } = await supabase
      .from(table)
      .update(row)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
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
  { supabase, user }: SignedIn,
  table: "domains" | "hubs" | "stars",
  input: unknown,
  invalidMessage: string,
  missing: string,
): Promise<Done> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return invalid(invalidMessage, parsed.error);
  const { data, error } = await supabase
    .from(table)
    .delete()
    .eq("id", parsed.data)
    .eq("user_id", user.id)
    .select("id");
  if (error) return dbFailure(error);
  return data.length > 0 ? { ok: true } : fail("not_found", missing);
}

/**
 * Checks that every id names a row of the user's sky, before a write that
 * touches several rows: one id of another user (or of nothing) refuses the
 * whole write, so nothing is changed.
 */
export async function checkOwned(
  { supabase, user }: SignedIn,
  table: "domains" | "hubs",
  ids: string[],
  missing: string,
): Promise<Done> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return { ok: true };
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("user_id", user.id)
    .in("id", wanted);
  if (error) return dbFailure(error);
  return data.length === wanted.length ? { ok: true } : fail("not_found", missing);
}
