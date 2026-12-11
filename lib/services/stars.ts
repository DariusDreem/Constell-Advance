import "server-only";
import { wouldCreateCycle } from "@/lib/constellation/status";
import { starSchema } from "@/lib/validation";
import { dbFailure, fail, invalid, type Done } from "./result";
import { deleteRow, type WriteMode } from "./rows";
import type { SignedIn } from "./session";

const MISSING = "Ce palier n'existe pas.";

/**
 * Creates or updates a star together with its prerequisites.
 * The skill-tree rules are checked here, on the server, whoever calls (the site
 * or the API): no loops, and no validating a star that is still locked.
 */
export async function saveStar(
  { supabase, user }: SignedIn,
  input: unknown,
  mode: WriteMode = "upsert",
): Promise<Done> {
  const parsed = starSchema.safeParse(input);
  if (!parsed.success) return invalid("Ce palier n'est pas valide.", parsed.error);
  const star = parsed.data;

  const [existing, links] = await Promise.all([
    supabase.from("stars").select("id, achieved_at").eq("user_id", user.id),
    supabase.from("star_prerequisites").select("star_id, prerequisite_id").eq("user_id", user.id),
  ]);
  if (existing.error) return dbFailure(existing.error);
  if (links.error) return dbFailure(links.error);

  const achievedOf = new Map<string, string | null>(
    (existing.data as { id: string; achieved_at: string | null }[]).map((row) => [
      row.id,
      row.achieved_at,
    ]),
  );
  const isNew = !achievedOf.has(star.id);
  if (isNew && mode === "update") return fail("not_found", MISSING);
  if (!isNew && mode === "create") return fail("conflict", "Cet identifiant est déjà utilisé.");
  if (star.prerequisiteIds.some((id) => !achievedOf.has(id))) {
    return fail("invalid", "Un des prérequis n'existe plus.");
  }

  const allLinks = links.data as { star_id: string; prerequisite_id: string }[];
  const prerequisitesOf = new Map<string, string[]>();
  for (const link of allLinks) {
    const list = prerequisitesOf.get(link.star_id) ?? [];
    list.push(link.prerequisite_id);
    prerequisitesOf.set(link.star_id, list);
  }
  const graph = [...achievedOf.keys()].map((id) => ({
    id,
    prerequisiteIds: prerequisitesOf.get(id) ?? [],
  }));
  if (wouldCreateCycle(graph, star.id, star.prerequisiteIds)) {
    return fail("conflict", "Ces prérequis créeraient une boucle entre les paliers.");
  }

  const wasAchieved = !isNew && achievedOf.get(star.id) !== null;
  const previous = new Set(prerequisitesOf.get(star.id) ?? []);
  const wanted = new Set(star.prerequisiteIds);

  if (star.achievedAt !== null) {
    // Validating a star requires all its prerequisites. An already achieved star
    // keeps its status, but cannot gain a prerequisite that is not achieved.
    const blocking = [...wanted].filter(
      (id) => achievedOf.get(id) === null && (!wasAchieved || !previous.has(id)),
    );
    if (blocking.length > 0) {
      return fail("conflict", "Ce palier est verrouillé : atteins d'abord ses prérequis.");
    }
  } else if (wasAchieved) {
    // Un-validating a star would leave the stars built on it achieved but locked.
    const achievedDependents = allLinks.some(
      (link) => link.prerequisite_id === star.id && achievedOf.get(link.star_id) !== null,
    );
    if (achievedDependents) {
      return fail("conflict", "Des paliers qui en dépendent sont atteints : annule-les d'abord.");
    }
  }

  const row = {
    domain_id: star.domainId,
    secondary_domain_id: star.secondaryDomainId,
    title: star.title,
    description: star.description,
    tier: star.tier,
    achieved_at: star.achievedAt,
    current_value: star.currentValue,
    target_value: star.targetValue,
    unit: star.unit,
  };
  const written = isNew
    ? await supabase
        .from("stars")
        .insert({ ...row, id: star.id, user_id: user.id, created_at: star.createdAt })
    : await supabase.from("stars").update(row).eq("id", star.id).eq("user_id", user.id);
  if (written.error) return dbFailure(written.error);

  // Only the links that actually change are touched: if one step fails, the
  // prerequisites that were kept are never lost.
  const removed = [...previous].filter((id) => !wanted.has(id));
  const added = [...wanted].filter((id) => !previous.has(id));
  if (removed.length > 0) {
    const deleted = await supabase
      .from("star_prerequisites")
      .delete()
      .eq("star_id", star.id)
      .eq("user_id", user.id)
      .in("prerequisite_id", removed);
    if (deleted.error) return dbFailure(deleted.error);
  }
  if (added.length > 0) {
    const inserted = await supabase.from("star_prerequisites").insert(
      added.map((prerequisiteId) => ({
        star_id: star.id,
        prerequisite_id: prerequisiteId,
        user_id: user.id,
      })),
    );
    if (inserted.error) return dbFailure(inserted.error);
  }
  return { ok: true, created: isNew };
}

/** Deletes a star; its prerequisite links go with it by cascade. */
export function deleteStar(session: SignedIn, input: unknown): Promise<Done> {
  return deleteRow(session, "stars", input, "Ce palier n'est pas valide.", MISSING);
}
