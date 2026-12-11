import { authed } from "@/lib/api/handler";
import { failure, json } from "@/lib/api/http";
import { readSky } from "@/lib/api/sky";

/** The whole sky of the signed-in user, as the site draws it. */
export const GET = authed("sky:read", async (_request, session) => {
  const result = await readSky(session);
  return result.ok ? json(result.sky) : failure(result);
});
