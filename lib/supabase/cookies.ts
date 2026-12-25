import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Attributes of the session cookies, for every client bound to cookies
 * (lib/supabase/server.ts and proxy.ts). They are added to the defaults of
 * `@supabase/ssr` (`Path=/`, `SameSite=Lax`, 400 days):
 * - `httpOnly`: hidden from JavaScript, so a script injected in a page cannot
 *   steal the refresh token. The site has no Supabase client in the browser;
 *   one would no longer find the session.
 * - `secure`: sent over HTTPS only. Off outside production, because some
 *   browsers refuse such a cookie on http://localhost.
 */
export function sessionCookieOptions(): CookieOptionsWithName {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production" };
}
