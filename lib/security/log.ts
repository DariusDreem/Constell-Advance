/*
 * Security events: one JSON line per event on the server's output, which the
 * host keeps and lets you search (Vercel: Logs, filter on "security").
 *
 * What is written: the event, when, the route (path without its query
 * string), the client's IP address and a short reason. What is never written:
 * passwords, tokens, cookies, emails. Every value goes through JSON.stringify,
 * so a value cannot add a fake line to the log (log injection).
 */

export type SecurityEvent =
  /** Signed in on the site (Server Action). */
  | "auth.login.succeeded"
  /** Sign-in refused on the site: wrong credentials, email not confirmed… */
  | "auth.login.refused"
  /** Sign-up refused on the site, by its own rules or by Supabase Auth. */
  | "auth.signup.refused"
  /** Token issued by POST /api/v1/auth/token. */
  | "auth.token.issued"
  /** Token refused: wrong credentials, invalid refresh token, bad request. */
  | "auth.token.refused"
  /** Too many attempts: Supabase Auth refused the request (HTTP 429). */
  | "auth.token.rate_limited"
  /** Session closed by POST /api/v1/auth/logout: its refresh token no longer works. */
  | "auth.logout"
  /** Account deleted by its owner, with all its data. */
  | "account.deleted"
  /** Deletion asked but not done: wrong password, Supabase not answering… */
  | "account.delete_refused"
  /** API request without a valid token or session (HTTP 401). */
  | "api.unauthenticated"
  /** Write sent from another site with the user's cookie (HTTP 403). */
  | "api.cross_site_refused"
  /** Token or session without the scope the operation needs (HTTP 403). */
  | "api.scope_refused"
  /** The browser blocked something the Content-Security-Policy does not allow. */
  | "csp.violation";

const WARNINGS = new Set<SecurityEvent>([
  "auth.login.refused",
  "auth.signup.refused",
  "auth.token.refused",
  "auth.token.rate_limited",
  "account.delete_refused",
  "api.unauthenticated",
  "api.cross_site_refused",
  "api.scope_refused",
  "csp.violation",
]);

type Detail = string | number | boolean | null | undefined;

/** Longest value kept: enough for a path or a reason, not for a flood. */
const MAX_LENGTH = 200;

function clip(value: Detail): Detail {
  return typeof value === "string" && value.length > MAX_LENGTH
    ? `${value.slice(0, MAX_LENGTH)}…`
    : value;
}

/** The client's address: first hop of X-Forwarded-For, as set by the host (Vercel). */
function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || null;
}

/** Origin and path of a URL, without its query string or fragment. */
export function withoutQuery(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol.startsWith("http") ? `${parsed.origin}${parsed.pathname}` : url;
  } catch {
    return url.split(/[?#]/)[0];
  }
}

export interface RequestFacts {
  method?: string;
  path?: string;
  ip?: string | null;
}

/** What is logged about an HTTP request. */
export function requestFacts(request: Request): RequestFacts {
  return {
    method: request.method,
    path: new URL(request.url).pathname,
    ip: clientIp(request.headers),
  };
}

/** What is logged about a Server Action: it has headers, not a Request. */
export function actionFacts(headers: Headers, path: string): RequestFacts {
  return { method: "POST", path, ip: clientIp(headers) };
}

/** Writes one security event. Warnings go to stderr, the rest to stdout. */
export function logSecurityEvent(
  event: SecurityEvent,
  facts: RequestFacts,
  details: Record<string, Detail> = {},
): void {
  const level = WARNINGS.has(event) ? "warn" : "info";
  const entry: Record<string, Detail> = {
    type: "security",
    level,
    event,
    time: new Date().toISOString(),
  };
  for (const [key, value] of Object.entries({ ...facts, ...details })) {
    if (value !== undefined) entry[key] = clip(value);
  }
  const line = JSON.stringify(entry);
  if (level === "warn") console.warn(line);
  else console.info(line);
}
