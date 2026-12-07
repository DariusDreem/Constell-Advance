"use server";

import { arrangementSchema, domainSchema, idSchema } from "@/lib/validation";
import { requireUser, SAVE_FAILED } from "./session";
import type { ActionResult } from "./types";

const fail = (error: string): ActionResult => ({ ok: false, error });

/** Creates or updates a domain. Row level security keeps it inside the user's own sky. */
export async function saveDomain(input: unknown): Promise<ActionResult> {
  const parsed = domainSchema.safeParse(input);
  if (!parsed.success) return fail("Ce domaine n'est pas valide.");
  const session = await requireUser();
  if (!session.ok) return session;

  const { id, name, color, position, hubId } = parsed.data;
  const { error } = await session.supabase.from("domains").upsert({
    id,
    user_id: session.user.id,
    name,
    color,
    position,
    // The column only exists once the hubs migration has run.
    ...(hubId === undefined ? {} : { hub_id: hubId }),
  });
  return error ? fail(SAVE_FAILED) : { ok: true };
}

/** Deletes a domain and, by cascade, the stars that belong to it. */
export async function deleteDomain(input: unknown): Promise<ActionResult> {
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Ce domaine n'est pas valide.");
  const session = await requireUser();
  if (!session.ok) return session;

  const { error } = await session.supabase.from("domains").delete().eq("id", parsed.data);
  return error ? fail(SAVE_FAILED) : { ok: true };
}

/**
 * Stores where the domains sit after a drag in the sidebar: their order and,
 * when they were dragged to another centre, their new centre.
 */
export async function arrangeDomains(input: unknown): Promise<ActionResult> {
  const parsed = arrangementSchema.safeParse(input);
  if (!parsed.success) return fail("Cet ordre n'est pas valide.");
  const session = await requireUser();
  if (!session.ok) return session;

  const results = await Promise.all(
    parsed.data.map(({ id, position, hubId }) =>
      session.supabase
        .from("domains")
        // The centre column only exists once the hubs migration has run.
        .update({ position, ...(hubId === undefined ? {} : { hub_id: hubId }) })
        .eq("id", id),
    ),
  );
  return results.some((result) => result.error) ? fail(SAVE_FAILED) : { ok: true };
}
