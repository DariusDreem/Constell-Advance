import "server-only";
import { unstable_rethrow } from "next/navigation";
import { connection, type NextRequest } from "next/server";
import { fail } from "@/lib/services/result";
import { requireUser, userFromToken, type Session, type SignedIn } from "@/lib/services/session";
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

/** Bearer token first (apps, scripts), else the session cookie of the site. */
async function authenticate(request: NextRequest): Promise<Session> {
  const header = request.headers.get("authorization");
  if (header !== null) {
    const match = /^Bearer +(\S+)$/i.exec(header.trim());
    if (!match) return fail("unauthenticated", "En-tête attendu : Authorization: Bearer <jeton>.");
    return userFromToken(match[1]);
  }
  if (!SAFE_METHODS.has(request.method) && !sameOrigin(request)) {
    return fail("forbidden", "Requête refusée : elle vient d'un autre site.");
  }
  return requireUser();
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

/** Same as `handle`, for routes that need a signed-in user. */
export function authed<P extends Params = Record<string, never>>(
  run: (request: NextRequest, session: SignedIn, params: P) => Promise<Response>,
): Handler<P> {
  return handle<P>(async (request, params) => {
    const session = await authenticate(request);
    if (!session.ok) return failure(session);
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
