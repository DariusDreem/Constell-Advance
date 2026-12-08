import "server-only";
import { computeStatuses } from "@/lib/constellation/status";
import type { AccountUser, Domain, Point, Star, StarStatus } from "@/lib/constellation/types";
import { loadSky } from "@/lib/data";
import { fail, type Failure } from "@/lib/services/result";
import type { SignedIn } from "@/lib/services/session";

export interface HubView {
  id: string;
  name: string;
  position: number;
  x: number | null;
  y: number | null;
}

export type StarView = Star & { status: StarStatus };

/** The sky as the API shows it: the stars carry their status, worked out on the server. */
export interface SkyView {
  user: AccountUser;
  features: { hubs: boolean; positions: boolean };
  mainPosition: Point | null;
  hubs: HubView[];
  domains: Domain[];
  stars: StarView[];
}

export async function readSky({ supabase, user }: SignedIn): Promise<
  { ok: true; sky: SkyView } | Failure
> {
  const data = await loadSky(supabase, user);
  if (data.loadError) return fail("failed", data.loadError);
  const statuses = computeStatuses(data.stars);
  return {
    ok: true,
    sky: {
      user,
      features: { hubs: data.hubsEnabled, positions: data.positionsEnabled },
      mainPosition: data.mainPosition,
      hubs: data.hubs.map(({ id, name, position, x, y }) => ({
        id,
        name,
        position,
        x: x ?? null,
        y: y ?? null,
      })),
      domains: data.domains,
      stars: data.stars.map((star) => ({
        ...star,
        status: statuses.get(star.id) ?? "locked",
      })),
    },
  };
}

/** Reads one item of the sky after a write, or a 404-style failure. */
export async function readOne<K extends "hubs" | "domains" | "stars">(
  session: SignedIn,
  collection: K,
  id: string,
  missing: string,
): Promise<{ ok: true; item: SkyView[K][number] } | Failure> {
  const result = await readSky(session);
  if (!result.ok) return result;
  const list = result.sky[collection] as SkyView[K][number][];
  const item = list.find((entry) => entry.id === id);
  return item ? { ok: true, item } : fail("not_found", missing);
}
