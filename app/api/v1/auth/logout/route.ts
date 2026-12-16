import { authed, bearerToken } from "@/lib/api/handler";
import { failure, noContent } from "@/lib/api/http";
import { logSecurityEvent, requestFacts } from "@/lib/security/log";
import { closeSession } from "@/lib/services/logout";

/**
 * Closes the session of the token (or of the site's cookie): its refresh
 * token no longer gives new access tokens. Any session may close itself,
 * whatever its scopes: sky:read is the scope every session has.
 */
export const POST = authed("sky:read", async (request, session) => {
  const token = bearerToken(request) ?? null;
  const closed = await closeSession(session, token);
  if (!closed.ok) return failure(closed);
  logSecurityEvent("auth.logout", requestFacts(request), {
    userId: session.user.id,
    via: token ? "token" : "cookie",
  });
  return noContent();
});
