import { describe, expect, it } from "vitest";
import { computeStatuses, wouldCreateCycle } from "../lib/constellation/status";
import { DEMO_DOMAINS, DEMO_HUBS, DEMO_STARS } from "../lib/demo";
import { domainSchema, hubSchema, starSchema } from "../lib/validation";

/*
 * lib/demo.ts: the sky shown to visitors. It is written by hand, so these
 * tests check that it follows the same rules as a sky saved through the
 * services: valid fields, existing references, no loop, no achieved star
 * that would still be locked.
 */

const starIds = new Set(DEMO_STARS.map((star) => star.id));
const domainIds = new Set(DEMO_DOMAINS.map((domain) => domain.id));
const hubIds = new Set(DEMO_HUBS.map((hub) => hub.id));

describe("ciel de démonstration", () => {
  it("n'utilise chaque identifiant qu'une fois", () => {
    // Act
    const ids = [...DEMO_HUBS, ...DEMO_DOMAINS, ...DEMO_STARS].map((item) => item.id);

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("respecte les schémas de validation du site et de l'API", () => {
    // Act
    const refused = [
      ...DEMO_HUBS.filter((hub) => !hubSchema.safeParse(hub).success),
      ...DEMO_DOMAINS.filter((domain) => !domainSchema.safeParse(domain).success),
      ...DEMO_STARS.filter((star) => !starSchema.safeParse(star).success),
    ];

    // Assert
    expect(refused).toEqual([]);
  });

  it("ne cite que des centres, domaines et prérequis qui existent", () => {
    // Act
    const dangling = [
      ...DEMO_DOMAINS.filter((domain) => domain.hubId !== null && !hubIds.has(domain.hubId)),
      ...DEMO_STARS.filter(
        (star) =>
          !domainIds.has(star.domainId) ||
          (star.secondaryDomainId !== null && !domainIds.has(star.secondaryDomainId)) ||
          star.prerequisiteIds.some((id) => !starIds.has(id)),
      ),
    ];

    // Assert
    expect(dangling).toEqual([]);
  });

  it("ne contient aucune boucle de prérequis", () => {
    // Act
    const inLoop = DEMO_STARS.filter((star) =>
      wouldCreateCycle(DEMO_STARS, star.id, star.prerequisiteIds),
    );

    // Assert
    expect(inLoop).toEqual([]);
  });

  it("ne marque atteint aucun palier dont un prérequis ne l'est pas", () => {
    // Arrange
    const byId = new Map(DEMO_STARS.map((star) => [star.id, star]));

    // Act
    const lockedButAchieved = DEMO_STARS.filter(
      (star) =>
        star.achievedAt !== null &&
        star.prerequisiteIds.some((id) => byId.get(id)?.achievedAt === null),
    );

    // Assert
    expect(lockedButAchieved).toEqual([]);
  });

  it("montre les trois statuts : atteint, accessible et verrouillé", () => {
    // Act
    const statuses = new Set(computeStatuses(DEMO_STARS).values());

    // Assert
    expect(statuses).toEqual(new Set(["achieved", "available", "locked"]));
  });

  it("montre un palier à cheval sur deux domaines et un objectif chiffré", () => {
    // Act
    const bridge = DEMO_STARS.some((star) => star.secondaryDomainId !== null);
    const numeric = DEMO_STARS.some((star) => star.targetValue !== null);

    // Assert
    expect(bridge).toBe(true);
    expect(numeric).toBe(true);
  });

  it("range des domaines autour du centre principal et autour d'un second centre", () => {
    // Act
    const hubsUsed = new Set(DEMO_DOMAINS.map((domain) => domain.hubId));

    // Assert
    expect(hubsUsed).toEqual(new Set([null, ...hubIds]));
  });
});
