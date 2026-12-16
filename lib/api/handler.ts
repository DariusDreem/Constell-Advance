import "server-only";
import { unstable_rethrow } from "next/navigation";
import { connection, type NextRequest } from "next/server";
import { fail } from "@/lib/services/result";
import { requireUser, userFromToken, type Session, type SignedIn } from "@/lib/services/session";
import { logSecurityEvent, requestFacts } from "@/lib/security/log";
import { formatScope, type Scope } from "@/lib/security/scopes";
import { idSchema } from "@/lib/validation";
import { failure, problem } from "./http";

type Params = Record<string, string | string[]>;
type Handler<P extends Params> = (
  request: NextRequest,
  context: { params: Promise<P> },
) => Promise<Response>;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * A request may come from a browser on another site carrying the user's cookie.
 * Browsers always send Origin on writes, so a write is only accepted from this site.
 */
function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "")
    .split(",")[0]
    .trim();
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Logs a refused authentication, with how the client tried to authenticate. */
function refused(request: NextRequest, session: Session, reason: string): Session {
  if (!session.ok && session.kind === "unauthenticated") {
    logSecurityEvent("api.unauthenticated", requestFacts(request), { reason });
  }
  return session;
}

/**
 * The token of an `Authorization: Bearer <token>` header: null without the
 * header, undefined when the header is there but malformed.
 */
export function bearerToken(request: Request): string | null | undefined {
  const header = request.headers.get("authorization");
  if (header === null) return null;
  return /^Bearer +(\S+)$/i.exec(header.trim())?.[1];
}

/** Bearer token first (apps, scripts), else the session cookie of the site. */
async function authenticate(request: NextRequest): Promise<Session> {
  const token = bearerToken(request);
  if (token !== null) {
    if (token === undefined) {
      const session = fail("unauthenticated", "En-tête attendu : Authorization: Bearer <jeton>.");
      return refused(request, session, "malformed_authorization");
    }
    return refused(request, await userFromToken(token), "invalid_token");
  }
  if (!SAFE_METHODS.has(request.method) && !sameOrigin(request)) {
    logSecurityEvent("api.cross_site_refused", requestFacts(request), {
      origin: request.headers.get("origin"),
    });
    return fail("forbidden", "Requête refusée : elle vient d'un autre site.");
  }
  return refused(request, await requireUser(), "no_session");
}

/**
 * Wraps a route: runs at request time only, and turns an unexpected exception
 * into a 500 problem instead of an HTML error page.
 */
export function handle<P extends Params = Record<string, never>>(
  run: (request: NextRequest, params: P) => Promise<Response>,
): Handler<P> {
  return async (request, context) => {
    await connection();
    try {
      return await run(request, await context.params);
    } catch (error) {
      unstable_rethrow(error);
      console.error(error);
      return problem(500, "failed", "Erreur interne. Réessaie dans un instant.");
    }
  };
}

/**
 * 403 for a token without the scope an operation needs. The header says which
 * scope is missing, as RFC 6750 §3.1 asks.
 */
function insufficientScope(scope: Scope): Response {
  return problem(403, "insufficient_scope", `Ce jeton n'a pas le scope ${scope}.`, undefined, {
    "WWW-Authenticate": `Bearer realm="constellation", error="insufficient_scope", scope="${scope}"`,
  });
}

/**
 * Same as `handle`, for routes that need a signed-in user whose session has
 * `scope`: sky:read to read the sky, sky:write to change it. The scope is
 * checked before the route reads its body or the sky.
 */
export function authed<P extends Params = Record<string, never>>(
  scope: Scope,
  run: (request: NextRequest, session: SignedIn, params: P) => Promise<Response>,
): Handler<P> {
  return handle<P>(async (request, params) => {
    const session = await authenticate(request);
    if (!session.ok) return failure(session);
    if (!session.scopes.includes(scope)) {
      logSecurityEvent("api.scope_refused", requestFacts(request), {
        userId: session.user.id,
        required: scope,
        granted: formatScope(session.scopes),
      });
      return insufficientScope(scope);
    }
    return run(request, session, params);
  });
}

/** The `{id}` of a path, checked to be a UUID. */
export function pathId(raw: string): { ok: true; id: string } | { ok: false; response: Response } {
  const parsed = idSchema.safeParse(raw);
  if (parsed.success) return { ok: true, id: parsed.data };
  return {
    ok: false,
    response: problem(400, "invalid", "Identifiant invalide : un UUID est attendu.", [
      { path: "id", message: "UUID attendu." },
    ]),
  };
}
