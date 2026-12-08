"use server";

import * as domains from "@/lib/services/domains";
import { runAction } from "./run";
import type { ActionResult } from "./types";

/** Creates or updates a domain. */
export async function saveDomain(input: unknown): Promise<ActionResult> {
  return runAction((session) => domains.saveDomain(session, input));
}

/** Deletes a domain and, by cascade, the stars that belong to it. */
export async function deleteDomain(input: unknown): Promise<ActionResult> {
  return runAction((session) => domains.deleteDomain(session, input), { idempotent: true });
}

/** Stores the order and centre of the domains after a drag in the sidebar. */
export async function arrangeDomains(input: unknown): Promise<ActionResult> {
  return runAction((session) => domains.arrangeDomains(session, input));
}
