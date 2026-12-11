import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import * as domains from "@/lib/services/domains";
import * as hubs from "@/lib/services/hubs";
import type { Done } from "@/lib/services/result";
import type { WriteMode } from "@/lib/services/rows";
import type { SignedIn } from "@/lib/services/session";
import * as stars from "@/lib/services/stars";
import { idSchema } from "@/lib/validation";
import { authed, pathId } from "./handler";
import { failure, isObject, json, noContent, problem, readBody } from "./http";
import { readOne, readSky, type SkyView } from "./sky";

type Collection = "hubs" | "domains" | "stars";

interface Resource {
  missing: string;
  save: (session: SignedIn, input: unknown, mode: WriteMode) => Promise<Done>;
  remove: (session: SignedIn, id: string) => Promise<Done>;
  /** Fields the server fills in itself. */
  prepare?: (body: Record<string, unknown>) => Record<string, unknown>;
}

/** The three collections share the same routes; only the rules behind `save` differ. */
const RESOURCES: Record<Collection, Resource> = {
  hubs: { missing: "Ce centre n'existe pas.", save: hubs.saveHub, remove: hubs.deleteHub },
  domains: {
    missing: "Ce domaine n'existe pas.",
    save: domains.saveDomain,
    remove: domains.deleteDomain,
  },
  stars: {
    missing: "Ce palier n'existe pas.",
    save: stars.saveStar,
    remove: stars.deleteStar,
    // Only used when the star is created; an update keeps the original date.
    prepare: (body) => ({ ...body, createdAt: new Date().toISOString() }),
  },
};

const NOT_AN_OBJECT = "Le corps doit être un objet JSON.";

/** Query string of GET /stars. */
const starFilters = z.object({
  domainId: idSchema.optional(),
  status: z.enum(["achieved", "available", "locked"]).optional(),
});

function filterStars(list: SkyView["stars"], request: NextRequest) {
  const parsed = starFilters.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) {
    return problem(
      400,
      "invalid",
      "Filtre invalide.",
      parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  const { domainId, status } = parsed.data;
  return list.filter(
    (star) =>
      (!domainId || star.domainId === domainId || star.secondaryDomainId === domainId) &&
      (!status || star.status === status),
  );
}

/** GET /{collection} */
export function listRoute(collection: Collection) {
  return authed("sky:read", async (request, session) => {
    const result = await readSky(session);
    if (!result.ok) return failure(result);
    const list = result.sky[collection];
    if (collection !== "stars") return json(list);
    const filtered = filterStars(result.sky.stars, request);
    return filtered instanceof Response ? filtered : json(filtered);
  });
}

/** POST /{collection}: the id may be given (the site makes its own), else the server picks one. */
export function createRoute(collection: Collection) {
  const { save, prepare, missing } = RESOURCES[collection];
  return authed("sky:write", async (request, session) => {
    const body = await readBody(request);
    if (!body.ok) return body.response;
    if (!isObject(body.value)) return problem(400, "invalid", NOT_AN_OBJECT);
    const id = body.value.id ?? crypto.randomUUID();
    const saved = await save(session, { ...(prepare?.(body.value) ?? body.value), id }, "create");
    if (!saved.ok) return failure(saved);
    const read = await readOne(session, collection, String(id), missing);
    if (!read.ok) return failure(read);
    return json(read.item, 201, { Location: `/api/v1/${collection}/${String(id)}` });
  });
}

/** GET /{collection}/{id} */
export function getRoute(collection: Collection) {
  const { missing } = RESOURCES[collection];
  return authed<{ id: string }>("sky:read", async (_request, session, params) => {
    const id = pathId(params.id);
    if (!id.ok) return id.response;
    const read = await readOne(session, collection, id.id, missing);
    return read.ok ? json(read.item) : failure(read);
  });
}

/** PUT /{collection}/{id}: replaces an existing item (404 if there is none). */
export function updateRoute(collection: Collection) {
  const { save, prepare, missing } = RESOURCES[collection];
  return authed<{ id: string }>("sky:write", async (request, session, params) => {
    const id = pathId(params.id);
    if (!id.ok) return id.response;
    const body = await readBody(request);
    if (!body.ok) return body.response;
    if (!isObject(body.value)) return problem(400, "invalid", NOT_AN_OBJECT);
    const input = { ...(prepare?.(body.value) ?? body.value), id: id.id };
    const saved = await save(session, input, "update");
    if (!saved.ok) return failure(saved);
    const read = await readOne(session, collection, id.id, missing);
    return read.ok ? json(read.item) : failure(read);
  });
}

/** DELETE /{collection}/{id} */
export function deleteRoute(collection: Collection) {
  const { remove } = RESOURCES[collection];
  return authed<{ id: string }>("sky:write", async (_request, session, params) => {
    const id = pathId(params.id);
    if (!id.ok) return id.response;
    const removed = await remove(session, id.id);
    return removed.ok ? noContent() : failure(removed);
  });
}
