import { formatNumber } from "@/lib/format";
import { computeAncestors, computeStatuses } from "./status";
import { hubIdOf, MAIN_HUB_ID, MAIN_HUB_NAME } from "./sky";
import type { Domain, Hub, Star, StarStatus } from "./types";

/*
 * The sky in words: what the drawing shows, for screen readers and for the
 * list view (components/constellation/SkyList.tsx), its accessible equivalent.
 */

export const STATUS_LABEL: Record<StarStatus, string> = {
  achieved: "Atteinte",
  available: "Accessible",
  locked: "Verrouillée",
};

/** "7,5 sur 10 km": a numeric goal said in words rather than with a slash. */
export function describeGoal(star: Pick<Star, "currentValue" | "targetValue" | "unit">): string | null {
  if (star.targetValue === null) return null;
  const unit = star.unit ? ` ${star.unit}` : "";
  return `${formatNumber(star.currentValue ?? 0)} sur ${formatNumber(star.targetValue)}${unit}`;
}

/**
 * What the drawing tells about a star besides its title and status: its size
 * (importance), the sector it sits in (domains), its progress ring and the
 * lines that lead to it (prerequisites).
 * "Palier majeur, domaine Sport, 0 sur 21,1 km, après 10 km"
 */
export function describeStar(star: Star, domains: Pick<Domain, "id" | "name">[], stars: Pick<Star, "id" | "title">[]): string {
  const domainNames = [star.domainId, star.secondaryDomainId]
    .map((id) => domains.find((domain) => domain.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  const after = star.prerequisiteIds
    .map((id) => stars.find((other) => other.id === id)?.title)
    .filter((title): title is string => Boolean(title));
  return [
    star.tier === "major" ? "Palier majeur" : "Palier",
    domainNames.length > 1 ? `domaines ${domainNames.join(" et ")}` : domainNames.map((name) => `domaine ${name}`)[0],
    describeGoal(star),
    after.length > 0 ? `après ${after.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export interface ListedDomain {
  domain: Domain;
  /** The domain's stars, each one after the stars it depends on. */
  stars: Star[];
}

export interface ListedHub {
  id: string;
  name: string;
  domains: ListedDomain[];
}

/**
 * The sky as a list: centres in the order of the sky (the main one first),
 * their domains in sector order, and in each domain its stars from the first
 * steps to the last. A star is listed under its main domain only.
 */
export function listSky(hubs: Hub[], domains: Domain[], stars: Star[]): ListedHub[] {
  const hubIds = new Set(hubs.map((hub) => hub.id));
  const groups: ListedHub[] = [
    { id: MAIN_HUB_ID, name: MAIN_HUB_NAME, domains: [] },
    ...[...hubs]
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((hub) => ({ id: hub.id, name: hub.name, domains: [] })),
  ];
  const groupOf = new Map(groups.map((group) => [group.id, group]));
  // A star has strictly more ancestors than any of its prerequisites, so this
  // order always lists a prerequisite before the stars it unlocks.
  const ancestors = computeAncestors(stars);
  const depth = (star: Star) => ancestors.get(star.id)?.size ?? 0;
  const byProgression = (a: Star, b: Star) =>
    depth(a) - depth(b) || a.createdAt.localeCompare(b.createdAt) || a.title.localeCompare(b.title, "fr");

  for (const domain of [...domains].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))) {
    groupOf.get(hubIdOf(domain, hubIds))?.domains.push({
      domain,
      stars: stars.filter((star) => star.domainId === domain.id).sort(byProgression),
    });
  }
  return groups.filter((group) => group.domains.length > 0);
}

/** "1 palier débloqué : Semi-marathon." */
function listStars(titles: string[], singular: string, plural: string): string | null {
  if (titles.length === 0) return null;
  const count = titles.length === 1 ? `1 palier ${singular}` : `${titles.length} paliers ${plural}`;
  return `${count} : ${titles.join(", ")}.`;
}

/**
 * The sentence a screen reader hears once a star was created, changed or
 * deleted (`before` and `after` are the whole sky): what happened to it, and
 * which stars it unlocked or locked again. The drawing shows it with colours
 * and lines that cannot be heard.
 * "« 10 km » atteint. 1 palier débloqué : Semi-marathon."
 */
export function describeChange(before: Star[], after: Star[], id: string): string {
  const old = before.find((star) => star.id === id);
  const next = after.find((star) => star.id === id);
  if (!next) return old ? `« ${old.title} » supprimé.` : "";
  const name = `« ${next.title} »`;

  let sentence: string;
  if (!old) sentence = `${name} créé.`;
  else if (old.currentValue !== next.currentValue && next.targetValue !== null) {
    const reached = old.achievedAt === null && next.achievedAt !== null;
    sentence = `${name} : ${describeGoal(next)}${reached ? ", atteint." : "."}`;
  } else if (old.achievedAt === null && next.achievedAt !== null) sentence = `${name} atteint.`;
  else if (old.achievedAt !== null && next.achievedAt === null) sentence = `${name} n'est plus atteint.`;
  else sentence = `${name} enregistré.`;

  const was = computeStatuses(before);
  const now = computeStatuses(after);
  const changed = (from: string, to: string) =>
    after.filter((star) => star.id !== id && was.get(star.id) === from && now.get(star.id) === to).map((star) => star.title);
  return [
    sentence,
    listStars(changed("locked", "available"), "débloqué", "débloqués"),
    listStars(changed("available", "locked"), "de nouveau verrouillé", "de nouveau verrouillés"),
  ]
    .filter(Boolean)
    .join(" ");
}
