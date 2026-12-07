"use server";

import { hubPlacementSchema, hubSchema, idSchema } from "@/lib/validation";
import { requireUser, SAVE_FAILED } from "./session";
import type { ActionResult } from "./types";

const fail = (error: string): ActionResult => ({ ok: false, error });

/** Creates or renames a centre. Row level security keeps it inside the user's own sky. */
export async function saveHub(input: unknown): Promise<ActionResult> {
  const parsed = hubSchema.safeParse(input);
  if (!parsed.success) return fail("Ce centre n'est pas valide.");
  const session = await requireUser();
  if (!session.ok) return session;

  const { id, name, position } = parsed.data;
  const { error } = await session.supabase
    .from("hubs")
    .upsert({ id, user_id: session.user.id, name, position });
  return error ? fail(SAVE_FAILED) : { ok: true };
}

/**
 * Stores where the centres sit after one has been dragged in the sky. The main
 * centre has no row of its own: its position goes to the user's sky settings.
 */
export async function placeHubs(input: unknown): Promise<ActionResult> {
  const parsed = hubPlacementSchema.safeParse(input);
  if (!parsed.success) return fail("Ces positions ne sont pas valides.");
  const session = await requireUser();
  if (!session.ok) return session;
  const { supabase, user } = session;

  const results = await Promise.all(
    parsed.data.map(({ hubId, x, y }) =>
      hubId === "main"
        ? supabase.from("sky_settings").upsert({ user_id: user.id, main_x: x, main_y: y })
        : supabase.from("hubs").update({ x, y }).eq("id", hubId),
    ),
  );
  return results.some((result) => result.error) ? fail(SAVE_FAILED) : { ok: true };
}

/** Forgets every hand-made position: the constellations are arranged automatically again. */
export async function resetHubPlacement(): Promise<ActionResult> {
  const session = await requireUser();
  if (!session.ok) return session;
  const { supabase, user } = session;

  const [hubs, settings] = await Promise.all([
    supabase.from("hubs").update({ x: null, y: null }).not("x", "is", null),
    supabase.from("sky_settings").delete().eq("user_id", user.id),
  ]);
  return hubs.error || settings.error ? fail(SAVE_FAILED) : { ok: true };
}

/** Deletes a centre; its domains go back to the main centre (the database sets them free). */
export async function deleteHub(input: unknown): Promise<ActionResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Ce centre n'est pas valide.");
  const session = await requireUser();
  if (!session.ok) return session;

  const { error } = await session.supabase.from("hubs").delete().eq("id", parsed.data);
  return error ? fail(SAVE_FAILED) : { ok: true };
}
