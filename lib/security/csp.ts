/*
 * Content Security Policy: the list of sources the browser may load and run
 * for a response. Anything else (a script injected into a page, a style from
 * another site, the page shown in a frame) is refused by the browser and
 * reported to CSP_REPORT_PATH.
 *
 * Pages get a fresh nonce on every request (proxy.ts): Next.js reads it from
 * the request's Content-Security-Policy header and adds it to its own scripts,
 * so only scripts written by this server run. Pages are therefore rendered on
 * every request (app/layout.tsx): a page built in advance would carry no nonce.
 */

/** Where browsers send the policy violations (app/api/csp-report/route.ts). */
export const CSP_REPORT_PATH = "/api/csp-report";

/** Name of the Reporting API endpoint, declared in the Reporting-Endpoints header. */
export const REPORT_GROUP = "csp";

/** Header that declares the reporting endpoint for `report-to`. */
export const REPORTING_ENDPOINTS = `${REPORT_GROUP}="${CSP_REPORT_PATH}"`;

const reporting = [`report-uri ${CSP_REPORT_PATH}`, `report-to ${REPORT_GROUP}`];

/** 128 random bits, base64: unguessable and different on every request. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

function join(directives: string[]): string {
  return directives.join("; ");
}

/**
 * Policy of the pages of the site.
 * - Scripts: only those carrying the nonce, and what they load themselves
 *   ('strict-dynamic'); no inline script, no eval in production.
 * - Styles: style sheets of this site and inline <style> carrying the nonce.
 *   `style` attributes stay allowed (style-src-attr): React writes the colours
 *   and positions of the sky in them, and an attribute cannot run code.
 * - Everything else from this site only; no plugin, no <base>, no frame.
 * In development, React needs eval for its error stacks, and the styles of
 * hot reloading carry no nonce: both are allowed there, never in production.
 */
export function pagePolicy(nonce: string, { dev = false }: { dev?: boolean } = {}): string {
  return join([
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...reporting,
  ]);
}

/** Policy of the JSON answers of the API: they load nothing and are never framed. */
export const API_POLICY = join(["default-src 'none'", "frame-ancestors 'none'"]);

/**
 * Policy of the Swagger UI page (app/api/docs/route.ts): its two files from the
 * CDN, its one inline script (allowed by its hash), and requests to this site
 * only (the contract, and "Try it out").
 */
export function docsPolicy({
  scriptUrl,
  styleUrl,
  inlineScriptHash,
}: {
  scriptUrl: string;
  styleUrl: string;
  inlineScriptHash: string;
}): string {
  return join([
    "default-src 'none'",
    `script-src '${inlineScriptHash}' ${scriptUrl}`,
    `style-src ${styleUrl}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...reporting,
  ]);
}
