import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  API_POLICY,
  createNonce,
  CSP_REPORT_PATH,
  pagePolicy,
  REPORTING_ENDPOINTS,
} from "@/lib/security/csp";
import { sessionCookieOptions } from "@/lib/supabase/cookies";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { tokenIssuer, verifyAccessToken } from "@/lib/supabase/jwt";

/** The Swagger UI page sends its own policy (app/api/docs/route.ts). */
const DOCS_PATH = "/api/docs";

/** The Content-Security-Policy of a response, by path; null when the route sets its own. */
function policyFor(pathname: string, nonce: string): string | null {
  if (pathname === DOCS_PATH) return null;
  if (pathname.startsWith("/api/")) return API_POLICY;
  return pagePolicy(nonce, { dev: process.env.NODE_ENV === "development" });
}

/**
 * Where to send whoever asks for a page that is not meant for them, or null:
 * signed-in users have no use for the sign-in pages, visitors have no account
 * page. The pages of the account check the session again when they render.
 */
function redirectFor(pathname: string, signedIn: boolean): string | null {
  if (!signedIn) return pathname === "/compte" ? "/login" : null;
  if (pathname === "/login" || pathname === "/register") return "/";
  return pathname === "/compte/supprime" ? "/compte" : null;
}

/**
 * Runs before every page and API route:
 * - gives each page a fresh CSP nonce (lib/security/csp.ts);
 * - refreshes the Supabase session cookie before the page renders;
 * - sends signed-in users away from the login and register pages, and
 *   visitors away from the account page (redirectFor).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const policy = policyFor(pathname, createNonce());

  const refreshed: { name: string; value: string; options: object }[] = [];
  const refreshHeaders: Record<string, string> = {};
  let signedIn = false;
  const env = getSupabaseEnv();
  if (env && pathname !== CSP_REPORT_PATH) {
    const supabase = createServerClient(env.url, env.key, {
      cookieOptions: sessionCookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          // The page rendered next reads the refreshed cookie from the request.
          for (const { name, value } of list) request.cookies.set(name, value);
          refreshed.push(...list);
          Object.assign(refreshHeaders, headers);
        },
      },
    });
    // getSession refreshes an expired session; its token is then verified like any other.
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    signedIn = token ? (await verifyAccessToken(token, tokenIssuer(env.url))).ok : false;
  }

  let response: NextResponse;
  // Without Supabase there are no accounts to tell apart: every page shows.
  const destination = env ? redirectFor(pathname, signedIn) : null;
  if (destination) {
    const target = request.nextUrl.clone();
    target.pathname = destination;
    response = NextResponse.redirect(target);
  } else {
    // Next.js finds the nonce in the request's policy and adds it to its scripts.
    const headers = new Headers(request.headers);
    if (policy) headers.set("Content-Security-Policy", policy);
    response = NextResponse.next({ request: { headers } });
  }

  for (const { name, value, options } of refreshed) response.cookies.set(name, value, options);
  for (const [name, value] of Object.entries(refreshHeaders)) response.headers.set(name, value);
  if (policy) {
    response.headers.set("Content-Security-Policy", policy);
    response.headers.set("Reporting-Endpoints", REPORTING_ENDPOINTS);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
