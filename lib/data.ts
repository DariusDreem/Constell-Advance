import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import type { AccountUser, Domain, Hub, Point, Star, Tier } from "@/lib/constellation/types";
import { DEMO_DOMAINS, DEMO_HUBS, DEMO_STARS } from "@/lib/demo";
import { createClient, getSessionUser } from "@/lib/supabase/server";

export interface ConstellationData {
  /** demo: sample sky kept in memory. live: the signed-in user's sky, saved in Supabase. */
  mode: "demo" | "live";
  user: AccountUser | null;
  hubs: Hub[];
  /** False until the hubs migration (0002) has been run: centres cannot be created yet. */
  hubsEnabled: boolean;
  /** False until the positions migration (0003) has been run: centres cannot be moved yet. */
  positionsEnabled: boolean;
  /** Hand-made position of the main centre, or null while it is arranged automatically. */
  mainPosition: Point | null;
  domains: Domain[];
  stars: Star[];
  loadError: string | null;
}

interface HubRow {
  id: string;
  name: string;
  position: number;
  x?: number | null;
  y?: number | null;
}

interface DomainRow {
  id: string;
  name: string;
  color: string;
  position: number;
  hub_id?: string | null;
}

interface StarRow {
  id: string;
  domain_id: string;
  secondary_domain_id: string | null;
  title: string;
  description: string;
  tier: Tier;
  achieved_at: string | null;
  current_value: number | null;
  target_value: number | null;
  unit: string | null;
  created_at: string;
}

interface LinkRow {
  star_id: string;
  prerequisite_id: string;
}

const demo = (): ConstellationData => ({
  mode: "demo",
  user: null,
  hubs: DEMO_HUBS,
  hubsEnabled: true,
  positionsEnabled: true,
  mainPosition: null,
  domains: DEMO_DOMAINS,
  stars: DEMO_STARS,
  loadError: null,
});

const iso = (value: string): string => new Date(value).toISOString();

/** Loads the signed-in user's sky, or the demo sky for visitors. */
export async function loadConstellation(): Promise<ConstellationData> {
  // The Supabase client reads the clock (token expiry) as soon as it starts,
  // which Next.js forbids while prerendering: wait for the real request first.
  await connection();
  const supabase = await createClient();
  if (!supabase) return demo();
  const user = await getSessionUser(supabase);
  if (!user) return demo();
  return loadSky(supabase, user);
}

/**
 * Loads the sky of `user` through `supabase`, a client acting as that user
 * (session cookie on the site, bearer token in the API).
 */
export async function loadSky(
  supabase: SupabaseClient,
  user: AccountUser,
): Promise<ConstellationData> {
  // Each read names the user, on top of row level security (see lib/services/rows.ts).
  const [placedHubs, settings, stars, links] = await Promise.all([
    supabase.from("hubs").select("id, name, position, x, y").eq("user_id", user.id).order("position"),
    supabase.from("sky_settings").select("main_x, main_y").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("stars")
      .select(
        "id, domain_id, secondary_domain_id, title, description, tier, achieved_at, current_value, target_value, unit, created_at",
      )
      .eq("user_id", user.id)
      .order("created_at"),
    supabase.from("star_prerequisites").select("star_id, prerequisite_id").eq("user_id", user.id),
  ]);
  // Each migration adds a feature; without it, the sky works without that feature.
  const positionsEnabled = !placedHubs.error && !settings.error;
  const hubs = placedHubs.error
    ? await supabase.from("hubs").select("id, name, position").eq("user_id", user.id).order("position")
    : placedHubs;
  const hubsEnabled = !hubs.error;
  const mainRow = positionsEnabled
    ? (settings.data as { main_x: number | null; main_y: number | null } | null)
    : null;
  const mainPosition =
    mainRow && mainRow.main_x !== null && mainRow.main_y !== null
      ? { x: mainRow.main_x, y: mainRow.main_y }
      : null;
  const domains = await supabase
    .from("domains")
    .select(hubsEnabled ? "id, name, color, position, hub_id" : "id, name, color, position")
    .eq("user_id", user.id)
    .order("position");

  if (domains.error || stars.error || links.error) {
    return {
      mode: "live",
      user,
      hubs: [],
      hubsEnabled,
      positionsEnabled,
      mainPosition: null,
      domains: [],
      stars: [],
      loadError:
        "Impossible de charger ton ciel. Vérifie que la migration SQL a bien été exécutée dans Supabase.",
    };
  }

  const prerequisitesOf = new Map<string, string[]>();
  for (const link of links.data as LinkRow[]) {
    const list = prerequisitesOf.get(link.star_id) ?? [];
    list.push(link.prerequisite_id);
    prerequisitesOf.set(link.star_id, list);
  }

  return {
    mode: "live",
    user,
    hubs: hubsEnabled
      ? (hubs.data as HubRow[]).map((row) => ({
          id: row.id,
          name: row.name,
          position: row.position,
          x: row.x ?? null,
          y: row.y ?? null,
        }))
      : [],
    hubsEnabled,
    positionsEnabled,
    mainPosition,
    domains: (domains.data as unknown as DomainRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      position: row.position,
      hubId: row.hub_id ?? null,
    })),
    stars: (stars.data as StarRow[]).map((row) => ({
      id: row.id,
      domainId: row.domain_id,
      secondaryDomainId: row.secondary_domain_id,
      title: row.title,
      description: row.description,
      tier: row.tier,
      achievedAt: row.achieved_at ? iso(row.achieved_at) : null,
      currentValue: row.current_value,
      targetValue: row.target_value,
      unit: row.unit,
      createdAt: iso(row.created_at),
      prerequisiteIds: prerequisitesOf.get(row.id) ?? [],
    })),
    loadError: null,
  };
}
