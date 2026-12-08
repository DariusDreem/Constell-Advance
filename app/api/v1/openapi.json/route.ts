import { buildOpenApiDocument } from "@/lib/api/openapi";

/** The OpenAPI document. It depends on nothing at request time, so it is built once. */
export function GET() {
  return Response.json(buildOpenApiDocument());
}
