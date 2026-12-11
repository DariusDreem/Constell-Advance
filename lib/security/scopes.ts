/*
 * Scopes of the API (OAuth 2.0, RFC 6749 §3.3): what an access token may do.
 * A client asks for them at POST /api/v1/auth/token. The API checks the scope
 * of every operation (lib/api/handler.ts), and the row policies of the
 * database check it again (supabase/migrations/0004_token_scopes.sql), so a
 * read-only token cannot write even by calling Supabase directly.
 */

export const SCOPES = ["sky:read", "sky:write"] as const;
export type Scope = (typeof SCOPES)[number];

/** Shown in the OpenAPI document, next to each scope. */
export const SCOPE_DESCRIPTIONS: Record<Scope, string> = {
  "sky:read": "Lire son ciel : centres, domaines et paliers.",
  "sky:write": "Créer, modifier et supprimer dans son ciel (donne aussi sky:read).",
};

export function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value);
}

/**
 * Scopes asked for in a token request, separated by spaces; every scope when
 * the parameter is absent or empty. Writing gives reading too: the server
 * reads the sky to check the rules of a write, and PostgreSQL must see a row
 * to change it. Null when a scope is unknown (error invalid_scope).
 */
export function parseScope(raw: string | undefined): Scope[] | null {
  const asked = (raw ?? "").split(" ").filter((scope) => scope !== "");
  if (asked.length === 0) return [...SCOPES];
  if (!asked.every(isScope)) return null;
  return SCOPES.filter((scope) => scope === "sky:read" || asked.includes(scope));
}

/** The scopes as OAuth writes them: separated by one space, in a fixed order. */
export function formatScope(scopes: readonly Scope[]): string {
  return SCOPES.filter((scope) => scopes.includes(scope)).join(" ");
}

/** True when nothing is left out: such a session needs no row in token_scopes. */
export function hasEveryScope(scopes: readonly Scope[]): boolean {
  return SCOPES.every((scope) => scopes.includes(scope));
}
