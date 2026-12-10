import { NOT_CONFIGURED } from "@/lib/actions/types";
import { handle } from "@/lib/api/handler";
import { isObject, json, readBody } from "@/lib/api/http";
import { TokenRequest } from "@/lib/api/schemas";
import { logSecurityEvent, requestFacts, type RequestFacts } from "@/lib/security/log";
import { createTokenClient } from "@/lib/supabase/server";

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
 * grants). Nothing is stored on the server: the client keeps the tokens.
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

  const supabase = createTokenClient();
  if (!supabase) return tokenError(503, "temporarily_unavailable", NOT_CONFIGURED);
  const grant = parsed.data;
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
  logSecurityEvent("auth.token.issued", facts, {
    grant: grant.grant_type,
    userId: session.user.id,
  });
  return json(
    {
      access_token: session.access_token,
      token_type: "bearer",
      expires_in: session.expires_in,
      refresh_token: session.refresh_token,
      user: { id: session.user.id, email: session.user.email ?? "" },
    },
    200,
    { Pragma: "no-cache" },
  );
});
