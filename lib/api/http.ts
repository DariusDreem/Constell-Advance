import type { Failure, FailureKind, Issue } from "@/lib/services/result";

/** Codes carried by every error response, next to the HTTP status. */
export type ProblemCode =
  | FailureKind
  | "insufficient_scope"
  | "payload_too_large"
  | "unsupported_media_type";

const STATUS: Record<FailureKind, number> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  failed: 500,
  unavailable: 503,
};

const TITLES: Record<number, string> = {
  400: "Requête invalide",
  401: "Authentification requise",
  403: "Accès refusé",
  404: "Ressource introuvable",
  409: "Conflit avec l'état actuel",
  413: "Corps trop volumineux",
  415: "Type de contenu non pris en charge",
  500: "Erreur interne",
  503: "Service indisponible",
};

/** The API answers with the user's own data: nothing may be kept by a cache. */
const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

export function noContent(): Response {
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** An error in the "problem details" format of RFC 9457 (application/problem+json). */
export function problem(
  status: number,
  code: ProblemCode,
  detail: string,
  errors?: Issue[],
  extraHeaders?: Record<string, string>,
): Response {
  const headers: Record<string, string> = {
    ...NO_STORE,
    "Content-Type": "application/problem+json",
    ...extraHeaders,
  };
  if (status === 401) headers["WWW-Authenticate"] = 'Bearer realm="constellation"';
  const body = {
    type: "about:blank",
    title: TITLES[status] ?? "Erreur",
    status,
    detail,
    code,
    ...(errors && errors.length > 0 ? { errors } : {}),
  };
  return new Response(JSON.stringify(body), { status, headers });
}

export function failure(result: Failure): Response {
  return problem(STATUS[result.kind], result.kind, result.error, result.issues);
}

/** Largest body the API reads: far above any valid request (a star is a few kB). */
export const MAX_BODY_BYTES = 64 * 1024;

/** Reads at most `limit` bytes of the body; null when it is larger. */
export async function readText(request: Request, limit: number): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

type Body = { ok: true; value: unknown } | { ok: false; response: Response };

/**
 * Reads a JSON body (or, when `form` is set, an HTML form body as well).
 * Requiring the content type also keeps other sites out: a cross-site form
 * cannot send JSON without the browser asking this server first (CORS).
 */
export async function readBody(request: Request, { form = false } = {}): Promise<Body> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const isForm = form && type === "application/x-www-form-urlencoded";
  if (type !== "application/json" && !isForm) {
    const expected = form ? "application/json ou application/x-www-form-urlencoded" : "application/json";
    return {
      ok: false,
      response: problem(415, "unsupported_media_type", `Envoie le corps en ${expected}.`),
    };
  }
  const text = await readText(request, MAX_BODY_BYTES);
  if (text === null) {
    return {
      ok: false,
      response: problem(413, "payload_too_large", `Le corps dépasse ${MAX_BODY_BYTES / 1024} ko.`),
    };
  }
  if (isForm) return { ok: true, value: Object.fromEntries(new URLSearchParams(text)) };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: problem(400, "invalid", "Le corps n'est pas un JSON valide.") };
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
