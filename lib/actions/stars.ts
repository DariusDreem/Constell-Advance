"use server";

import * as stars from "@/lib/services/stars";
import { runAction } from "./run";
import type { ActionResult } from "./types";

/**
 * Creates or updates a star together with its prerequisites. The skill-tree
 * rules are checked again on the server, since a Server Action can be called directly.
 */
export async function saveStar(input: unknown): Promise<ActionResult> {
  return runAction((session) => stars.saveStar(session, input));
}

/** Deletes a star; its prerequisite links go with it by cascade. */
export async function deleteStar(input: unknown): Promise<ActionResult> {
  return runAction((session) => stars.deleteStar(session, input), { idempotent: true });
}
