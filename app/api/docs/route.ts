import { OPENAPI_PATH } from "@/lib/api/openapi";

/*
 * Interactive documentation of the API (Swagger UI). The files come from a CDN,
 * pinned to one version and checked by their hash (Subresource Integrity):
 * a changed file is refused by the browser instead of being run.
 */
const SWAGGER_UI = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";
const SCRIPT_HASH = "sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+";
const STYLE_HASH = "sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc";

const PAGE = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Constellation API — documentation</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css" integrity="${STYLE_HASH}" crossorigin="anonymous" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="${SWAGGER_UI}/swagger-ui-bundle.js" integrity="${SCRIPT_HASH}" crossorigin="anonymous"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: "${OPENAPI_PATH}",
        dom_id: "#swagger-ui",
        deepLinking: true,
      });
    </script>
  </body>
</html>`;

/** Static page: built once, like the document it shows. */
export function GET() {
  return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
