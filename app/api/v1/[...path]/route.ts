import { handle } from "@/lib/api/handler";
import { problem } from "@/lib/api/http";

/** Any other path under /api/v1 answers in JSON, like the rest of the API. */
const notFound = handle<{ path: string[] }>(async (request) =>
  problem(404, "not_found", `Aucune route ${request.method} ${request.nextUrl.pathname}.`),
);

export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
