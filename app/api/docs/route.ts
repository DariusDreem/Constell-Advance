import { createHash } from "node:crypto";
import { OPENAPI_PATH } from "@/lib/api/openapi";
import { docsPolicy, REPORTING_ENDPOINTS } from "@/lib/security/csp";

/*
 * Interactive documentation of the API (Swagger UI). The files come from a CDN,
 * pinned to one version and checked by their hash (Subresource Integrity):
 * a changed file is refused by the browser instead of being run.
 */
const SWAGGER_UI = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";
const SCRIPT_URL = `${SWAGGER_UI}/swagger-ui-bundle.js`;
const STYLE_URL = `${SWAGGER_UI}/swagger-ui.css`;
const SCRIPT_HASH = "sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+";
const STYLE_HASH = "sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc";

/**
 * The one inline script of the page. Its hash is in the Content-Security-Policy:
 * the browser runs it only if not one character has changed. The validator
 * badge is turned off: it would send the contract's address to swagger.io.
 */
const INIT_SCRIPT = `
      window.ui = SwaggerUIBundle({
        url: "${OPENAPI_PATH}",
        dom_id: "#swagger-ui",
        deepLinking: true,
        validatorUrl: null,
      });
    `;

const PAGE = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Constellation API — documentation</title>
    <link rel="stylesheet" href="${STYLE_URL}" integrity="${STYLE_HASH}" crossorigin="anonymous" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="${SCRIPT_URL}" integrity="${SCRIPT_HASH}" crossorigin="anonymous"></script>
    <script>${INIT_SCRIPT}</script>
  </body>
</html>`;

const DOCS_POLICY = docsPolicy({
  scriptUrl: SCRIPT_URL,
  styleUrl: STYLE_URL,
  inlineScriptHash: `sha256-${createHash("sha256").update(INIT_SCRIPT).digest("base64")}`,
});

/** Static page: built once, like the document it shows. */
export function GET() {
  return new Response(PAGE, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": DOCS_POLICY,
      "Reporting-Endpoints": REPORTING_ENDPOINTS,
    },
  });
}
