import { NOT_CONFIGURED } from "@/lib/actions/types";
import { handle } from "@/lib/api/handler";
import { isObject, json, readBody } from "@/lib/api/http";
import { TokenRequest } from "@/lib/api/schemas";
import { createTokenClient } from "@/lib/supabase/server";

/** Error of the token endpoint, in the format of RFC 6749 §5.2. */
function tokenError(status: number, error: string, description: string): Response {
  return json({ error, error_description: description }, status, { Pragma: "no-cache" });
}

/**
 * Issues an access token for the API (OAuth 2.0 "password" and "refresh_token"
 * grants). Nothing is stored on the server: the client keeps the tokens.
 */
export const POST = handle(async (request) => {
  const body = await readBody(request, { form: true });
  if (!body.ok) return body.response;
  const parsed = TokenRequest.safeParse(body.value);
  if (!parsed.success) {
    const grant = isObject(body.value) ? body.value.grant_type : undefined;
    if (typeof grant === "string" && grant !== "password" && grant !== "refresh_token") {
      return tokenError(400, "unsupported_grant_type", "grant_type : password ou refresh_token.");
    }
    return tokenError(400, "invalid_request", "Paramètres manquants ou invalides.");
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
    if (error?.status === 429) {
      return tokenError(429, "temporarily_unavailable", "Trop de tentatives : réessaie plus tard.");
    }
    if (error && (error.status ?? 0) >= 500) {
      return tokenError(503, "temporarily_unavailable", "Le service de connexion ne répond pas.");
    }
    if (error?.code === "email_not_confirmed") {
      return tokenError(400, "invalid_grant", "Email pas encore confirmé : ouvre le lien reçu.");
    }
    return tokenError(
      400,
      "invalid_grant",
      grant.grant_type === "password"
        ? "Email ou mot de passe incorrect."
        : "Jeton de rafraîchissement invalide ou expiré.",
    );
  }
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
