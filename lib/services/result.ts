import type { ZodError } from "zod";

/**
 * Why an operation was refused. The Server Actions only show the message; the
 * REST API turns the kind into an HTTP status (see lib/api/http.ts).
 */
export type FailureKind =
  | "invalid"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "unavailable"
  | "failed";

export interface Issue {
  /** Dotted path of the field, e.g. "prerequisiteIds.0". Empty for the whole input. */
  path: string;
  message: string;
}

export interface Failure {
  ok: false;
  kind: FailureKind;
  error: string;
  issues?: Issue[];
}

/** Outcome of a write. `created` is false when an existing row was replaced. */
export type Done = { ok: true; created?: boolean } | Failure;

export const SAVE_FAILED = "L'enregistrement a échoué. Réessaie dans un instant.";
export const SESSION_EXPIRED = "Ta session a expiré : reconnecte-toi.";
export const READ_ONLY_SESSION =
  "Cette session ne permet que la lecture : reconnecte-toi sur le site pour modifier ton ciel.";
export const MIGRATION_MISSING =
  "Cette fonctionnalité demande une migration Supabase qui n'a pas encore été exécutée.";

export function fail(kind: FailureKind, error: string, issues?: Issue[]): Failure {
  return issues && issues.length > 0 ? { ok: false, kind, error, issues } : { ok: false, kind, error };
}

/** A validation failure, with one entry per field the schema refused. */
export function invalid(error: string, zodError: ZodError): Failure {
  return fail(
    "invalid",
    error,
    zodError.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
  );
}

/**
 * Turns a database error into a failure. Constraint violations are the caller's
 * fault (they become 4xx); a missing table, column or function means a migration was
 * not run.
 */
export function dbFailure(error: { code?: string } | null | undefined): Failure {
  switch (error?.code) {
    case "23505":
      return fail("conflict", "Cet identifiant est déjà utilisé.");
    case "23503":
      return fail("invalid", "Un centre ou un domaine cité n'existe pas.");
    case "23514":
      return fail("invalid", "Une valeur ne respecte pas les règles de la base.");
    case "42P01":
    case "42703":
    case "PGRST202":
    case "PGRST204":
    case "PGRST205":
      return fail("unavailable", MIGRATION_MISSING);
    default:
      return fail("failed", SAVE_FAILED);
  }
}
