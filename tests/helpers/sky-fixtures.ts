import type { AccountUser } from "@/lib/constellation/types";
import type { Row } from "./fake-supabase";

/*
 * Named data for the service tests: two users, each with their own sky, and the
 * running scenario of the README (5 km, then 10 km, then a half marathon).
 */

export const ALICE: AccountUser = {
  id: "a1a1a1a1-0000-4000-8000-000000000001",
  email: "alice@exemple.fr",
};
export const BOB: AccountUser = {
  id: "b0b0b0b0-0000-4000-8000-000000000002",
  email: "bob@exemple.fr",
};

export const HUB_ALICE = "40000000-0000-4000-8000-0000000000a1";
export const HUB_BOB = "40000000-0000-4000-8000-0000000000b1";

export const DOMAIN_SPORT = "d0000000-0000-4000-8000-0000000000a1";
export const DOMAIN_CREATIF = "d0000000-0000-4000-8000-0000000000a2";
export const DOMAIN_BOB = "d0000000-0000-4000-8000-0000000000b1";

export const STAR_5KM = "50000000-0000-4000-8000-000000000005";
export const STAR_10KM = "50000000-0000-4000-8000-000000000010";
export const STAR_SEMI = "50000000-0000-4000-8000-000000000021";
export const STAR_NEW = "50000000-0000-4000-8000-0000000000ff";
export const STAR_BOB = "50000000-0000-4000-8000-0000000000b1";

export const UNKNOWN_ID = "99999999-0000-4000-8000-000000000000";
export const ACHIEVED_AT = "2026-12-08T10:00:00.000Z";
export const CREATED_AT = "2026-01-01T00:00:00.000Z";

export function hubRow(id: string, owner: AccountUser, extra: Row = {}): Row {
  return { id, user_id: owner.id, name: "Centre", position: 0, x: null, y: null, ...extra };
}

export function domainRow(id: string, owner: AccountUser, extra: Row = {}): Row {
  return { id, user_id: owner.id, name: "Domaine", color: "#7dd3fc", position: 0, ...extra };
}

export function starRow(
  id: string,
  owner: AccountUser,
  { achieved = false, domainId = DOMAIN_SPORT }: { achieved?: boolean; domainId?: string } = {},
): Row {
  return {
    id,
    user_id: owner.id,
    domain_id: domainId,
    secondary_domain_id: null,
    title: id,
    description: "",
    tier: "minor",
    achieved_at: achieved ? ACHIEVED_AT : null,
    current_value: null,
    target_value: null,
    unit: null,
    created_at: CREATED_AT,
  };
}

export function linkRow(starId: string, prerequisiteId: string, owner: AccountUser): Row {
  return { star_id: starId, prerequisite_id: prerequisiteId, user_id: owner.id };
}

/** What the site or the API sends to save a star (camelCase, every field present). */
export function starInput(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    domainId: DOMAIN_SPORT,
    secondaryDomainId: null,
    title: "Courir",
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
