import { authed } from "@/lib/api/handler";
import { failure, noContent, readBody } from "@/lib/api/http";
import { placeHubs, resetHubPlacement } from "@/lib/services/hubs";

/** Places centres by hand ("main" is the main centre). */
export const PUT = authed("sky:write", async (request, session) => {
  const body = await readBody(request);
  if (!body.ok) return body.response;
  const result = await placeHubs(session, body.value);
  return result.ok ? noContent() : failure(result);
});

/** Forgets every hand-made position: the constellations are arranged automatically again. */
export const DELETE = authed("sky:write", async (_request, session) => {
  const result = await resetHubPlacement(session);
  return result.ok ? noContent() : failure(result);
});
