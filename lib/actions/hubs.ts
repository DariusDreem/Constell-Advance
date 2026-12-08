"use server";

import * as hubs from "@/lib/services/hubs";
import { runAction } from "./run";
import type { ActionResult } from "./types";

/** Creates or renames a centre. */
export async function saveHub(input: unknown): Promise<ActionResult> {
  return runAction((session) => hubs.saveHub(session, input));
}

/** Stores where the centres sit after one has been dragged in the sky. */
export async function placeHubs(input: unknown): Promise<ActionResult> {
  return runAction((session) => hubs.placeHubs(session, input));
}

/** Forgets every hand-made position: the constellations are arranged automatically again. */
export async function resetHubPlacement(): Promise<ActionResult> {
  return runAction((session) => hubs.resetHubPlacement(session));
}

/** Deletes a centre; its domains go back to the main centre. */
export async function deleteHub(input: unknown): Promise<ActionResult> {
  return runAction((session) => hubs.deleteHub(session, input), { idempotent: true });
}
