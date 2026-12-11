import { NOT_CONFIGURED } from "@/lib/actions/types";
import { handle } from "@/lib/api/handler";
import { isObject, json, readBody } from "@/lib/api/http";
import { TokenRequest } from "@/lib/api/schemas";
import { logSecurityEvent, requestFacts, type RequestFacts } from "@/lib/security/log";
import { formatScope, hasEveryScope, parseScope, type Scope } from "@/lib/security/scopes";
import { restrictToken, tokenScopes } from "@/lib/services/session";
import { createTokenClient } from "@/lib/supabase/server";

const SCOPE_NOT_RECORDED = "Le scope du jeton n'a pas pu être enregistré. Réessaie dans un instant.";

/** Error of the token endpoint, in the format of RFC 6749 §5.2. */
function tokenError(status: number, error: string, description: string): Response {
  return json({ error, error_description: description }, status, { Pragma: "no-cache" });
}

/** A refused request, logged with its reason (never the username or the secrets). */
function refuse(
  facts: RequestFacts,
  grant: unknown,
  reason: string,
  status: number,
  error: string,
  description: string,
): Response {
  logSecurityEvent(status === 429 ? "auth.token.rate_limited" : "auth.token.refused", facts, {
    grant: typeof grant === "string" ? grant : null,
    reason,
  });
  return tokenError(status, error, description);
}

/**
 * Issues an access token for the API (OAuth 2.0 "password" and "refresh_token"
 * grants). The client keeps the tokens; the server only records the scope of a
 * token limited to some scopes (table token_scopes, migration 0004).
 */
export const POST = handle(async (request) => {
  const facts = requestFacts(request);
  const body = await readBody(request, { form: true });
  if (!body.ok) return body.response;
  const parsed = TokenRequest.safeParse(body.value);
  if (!parsed.success) {
    const grant = isObject(body.value) ? body.value.grant_type : undefined;
    if (typeof grant === "string" && grant !== "password" && grant !== "refresh_token") {
      const description = "grant_type : password ou refresh_token.";
      return refuse(facts, grant, "unsupported_grant_type", 400, "unsupported_grant_type", description);
    }
    const description = "Paramètres manquants ou invalides.";
    return refuse(facts, grant, "invalid_request", 400, "invalid_request", description);
  }

  const grant = parsed.data;
  const asked = parseScope(grant.scope);
  if (!asked) {
    const description = "scope : sky:read, sky:write, ou les deux séparés par une espace.";
    return refuse(facts, grant.grant_type, "invalid_scope", 400, "invalid_scope", description);
  }

  const supabase = createTokenClient();
  if (!supabase) return tokenError(503, "temporarily_unavailable", NOT_CONFIGURED);
  const { data, error } =
    grant.grant_type === "password"
      ? await supabase.auth.signInWithPassword({ email: grant.username, password: grant.password })
      : await supabase.auth.refreshSession({ refresh_token: grant.refresh_token });

  const session = data.session;
  if (error || !session) {
    const kind = grant.grant_type;
    if (error?.status === 429) {
      const description = "Trop de tentatives : réessaie plus tard.";
      return refuse(facts, kind, "rate_limited", 429, "temporarily_unavailable", description);
    }
    if (error && (error.status ?? 0) >= 500) {
      return tokenError(503, "temporarily_unavailable", "Le service de connexion ne répond pas.");
    }
    if (error?.code === "email_not_confirmed") {
      const description = "Email pas encore confirmé : ouvre le lien reçu.";
      return refuse(facts, kind, "email_not_confirmed", 400, "invalid_grant", description);
    }
    const description =
      kind === "password"
        ? "Email ou mot de passe incorrect."
        : "Jeton de rafraîchissement invalide ou expiré.";
    return refuse(facts, kind, error?.code ?? "invalid_grant", 400, "invalid_grant", description);
  }

  // A new token gets the scopes asked for. A refreshed one keeps those of its
  // session: asking for more on a refresh gives nothing more (RFC 6749 §3.3),
  // and the response says which scopes the token really has.
  let granted: Scope[];
  if (grant.grant_type === "password") {
    if (!hasEveryScope(asked)) {
      const restricted = await restrictToken(session.access_token, session.user.id, asked);
      if (!restricted.ok) {
        // The tokens are never sent: their session is closed so nobody can use it.
        await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
        const description = restricted.kind === "unavailable" ? restricted.error : SCOPE_NOT_RECORDED;
        return tokenError(503, "temporarily_unavailable", description);
      }
    }
    granted = asked;
  } else {
    const current = await tokenScopes(session.access_token);
    if (!current.ok) return tokenError(503, "temporarily_unavailable", current.error);
    granted = current.scopes;
  }

  logSecurityEvent("auth.token.issued", facts, {
    grant: grant.grant_type,
    userId: session.user.id,
    scope: formatScope(granted),
  });
  return json(
    {
      access_token: session.access_token,
      token_type: "bearer",
      expires_in: session.expires_in,
      refresh_token: session.refresh_token,
      scope: formatScope(granted),
      user: { id: session.user.id, email: session.user.email ?? "" },
    },
    200,
    { Pragma: "no-cache" },
  );
});
