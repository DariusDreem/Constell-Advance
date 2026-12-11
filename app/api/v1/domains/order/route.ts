import { authed } from "@/lib/api/handler";
import { failure, noContent, readBody } from "@/lib/api/http";
import { arrangeDomains } from "@/lib/services/domains";

/** Stores the order of the domains and, for those that moved, their new centre. */
export const PUT = authed("sky:write", async (request, session) => {
  const body = await readBody(request);
  if (!body.ok) return body.response;
  const result = await arrangeDomains(session, body.value);
  return result.ok ? noContent() : failure(result);
});
