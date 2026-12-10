import type { Domain, Star } from "@/lib/constellation/types";
import { ACHIEVED_AT, CREATED_AT, DOMAIN_CREATIF, DOMAIN_SPORT, STAR_10KM, STAR_5KM, STAR_SEMI } from "./sky-fixtures";

/*
 * The sky as the components see it (camelCase objects, as lib/data.ts returns
 * them), for the component tests. Same running scenario as the service tests:
 * 5 km achieved, then 10 km available, then a locked half marathon.
 */

export const STAR_CROQUIS = "50000000-0000-4000-8000-0000000000c1";

export function domain(id: string, name: string, extra: Partial<Domain> = {}): Domain {
  return { id, name, color: "#7dd3fc", position: 0, hubId: null, ...extra };
}

export function star(id: string, title: string, extra: Partial<Star> = {}): Star {
  return {
    id,
    domainId: DOMAIN_SPORT,
    secondaryDomainId: null,
    title,
    description: "",
    tier: "minor",
    achievedAt: null,
    currentValue: null,
    targetValue: null,
    unit: null,
    createdAt: CREATED_AT,
    prerequisiteIds: [],
    ...extra,
  };
}

export const SPORT = domain(DOMAIN_SPORT, "Sport", { color: "#7dd3fc", position: 0 });
export const CREATIF = domain(DOMAIN_CREATIF, "Créatif", { color: "#fcd34d", position: 1 });

export const FIVE_KM = star(STAR_5KM, "5 km", { achievedAt: ACHIEVED_AT });
export const TEN_KM = star(STAR_10KM, "10 km", { prerequisiteIds: [STAR_5KM] });
export const SEMI = star(STAR_SEMI, "Semi-marathon", { tier: "major", prerequisiteIds: [STAR_10KM] });
export const CROQUIS = star(STAR_CROQUIS, "Premier croquis", { domainId: DOMAIN_CREATIF });

export const DOMAINS = [SPORT, CREATIF];
export const STARS = [FIVE_KM, TEN_KM, SEMI, CROQUIS];
