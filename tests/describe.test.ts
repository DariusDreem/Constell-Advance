import { describe, expect, it } from "vitest";
import { describeChange, describeGoal, describeStar, listSky } from "../lib/constellation/describe";
import { MAIN_HUB_ID } from "../lib/constellation/sky";
import type { Hub } from "../lib/constellation/types";
import { ACHIEVED_AT, HUB_ALICE, STAR_10KM, STAR_5KM, STAR_SEMI } from "./helpers/sky-fixtures";
import {
  CREATIF,
  CROQUIS,
  DOMAINS,
  FIVE_KM,
  SEMI,
  SPORT,
  STAR_CROQUIS,
  STARS,
  TEN_KM,
  domain,
  star,
} from "./helpers/sky-model";

/*
 * lib/constellation/describe.ts: the sky in words, for screen readers and for
 * the list view. Same scenario as the other tests: 5 km achieved, then 10 km,
 * then a half marathon (major), and a sketch in the « Créatif » domain.
 */

describe("describeGoal", () => {
  it("dit un objectif chiffré en toutes lettres, avec son unité", () => {
    // Act & Assert
    expect(describeGoal({ currentValue: 7.5, targetValue: 10, unit: "km" })).toBe("7,5 sur 10 km");
  });

  it("compte zéro tant que rien n'est saisi, et se passe d'unité", () => {
    // Act & Assert
    // French number format: a narrow no-break space between thousands.
    expect(describeGoal({ currentValue: null, targetValue: 15000, unit: null })).toBe("0 sur 15 000");
  });

  it("ne dit rien d'un palier sans objectif chiffré", () => {
    // Act & Assert
    expect(describeGoal({ currentValue: null, targetValue: null, unit: null })).toBeNull();
  });
});

describe("describeStar", () => {
  it("dit l'importance et le domaine d'un premier palier", () => {
    // Act & Assert
    expect(describeStar(FIVE_KM, DOMAINS, STARS)).toBe("Palier, domaine Sport");
  });

  it("dit ce que montrent les lignes : les paliers à atteindre avant", () => {
    // Act & Assert
    expect(describeStar(SEMI, DOMAINS, STARS)).toBe("Palier majeur, domaine Sport, après 10 km");
  });

  it("dit les deux domaines d'une étoile pont et sa progression", () => {
    // Arrange
    const bridge = star("pont", "Courir pour peindre", {
      secondaryDomainId: CREATIF.id,
      currentValue: 3,
      targetValue: 12,
      unit: "toiles",
      prerequisiteIds: [STAR_5KM, STAR_10KM],
    });

    // Act & Assert
    expect(describeStar(bridge, DOMAINS, STARS)).toBe(
      "Palier, domaines Sport et Créatif, 3 sur 12 toiles, après 5 km, 10 km",
    );
  });

  it("ignore un domaine ou un prérequis inconnu", () => {
    // Arrange
    const lost = star("perdu", "Perdu", { domainId: "inconnu", prerequisiteIds: ["inconnu"] });

    // Act & Assert
    expect(describeStar(lost, DOMAINS, STARS)).toBe("Palier");
  });
});

describe("listSky", () => {
  it("range les paliers de chaque domaine du premier au dernier pas", () => {
    // Arrange: the half marathon is listed first in the data.
    const stars = [SEMI, TEN_KM, CROQUIS, FIVE_KM];

    // Act
    const [main] = listSky([], DOMAINS, stars);

    // Assert
    expect(main.id).toBe(MAIN_HUB_ID);
    expect(main.domains.map(({ domain, stars: listed }) => [domain.name, listed.map((s) => s.title)])).toEqual([
      ["Sport", ["5 km", "10 km", "Semi-marathon"]],
      ["Créatif", ["Premier croquis"]],
    ]);
  });

  it("suit l'ordre des secteurs, puis la date de création et le titre", () => {
    // Arrange
    const later = star("b", "Bouger", { createdAt: "2026-02-01T00:00:00.000Z" });
    const earlier = star("z", "Zen", { createdAt: "2026-01-15T00:00:00.000Z" });
    const twin = star("a", "Aller", { createdAt: "2026-02-01T00:00:00.000Z" });
    const domains = [{ ...SPORT, position: 2 }, { ...CREATIF, position: 1 }];

    // Act
    const [main] = listSky([], domains, [later, earlier, twin]);

    // Assert
    expect(main.domains.map(({ domain }) => domain.name)).toEqual(["Créatif", "Sport"]);
    expect(main.domains[1].stars.map((s) => s.title)).toEqual(["Zen", "Aller", "Bouger"]);
  });

  it("regroupe les domaines par centre, dans l'ordre du ciel, sans centre vide", () => {
    // Arrange
    const hubs: Hub[] = [
      { id: "vide", name: "Vide", position: 0 },
      { id: HUB_ALICE, name: "Vie pro", position: 1 },
    ];
    const pro = { ...CREATIF, hubId: HUB_ALICE };
    const orphan = domain("orphelin", "Orphelin", { hubId: "centre-supprime", position: 3 });

    // Act
    const groups = listSky(hubs, [SPORT, pro, orphan], STARS);

    // Assert
    expect(groups.map((group) => [group.name, group.domains.map(({ domain: d }) => d.name)])).toEqual([
      ["Principal", ["Sport", "Orphelin"]],
      ["Vie pro", ["Créatif"]],
    ]);
  });

  it("garde un domaine sans palier, et ne liste un pont que sous son domaine principal", () => {
    // Arrange
    const bridge = star("pont", "Pont", { secondaryDomainId: CREATIF.id });

    // Act
    const [main] = listSky([], DOMAINS, [bridge]);

    // Assert
    expect(main.domains.map(({ domain, stars }) => [domain.name, stars.length])).toEqual([
      ["Sport", 1],
      ["Créatif", 0],
    ]);
  });

  it("ne liste rien pour un ciel sans domaine", () => {
    // Act & Assert
    expect(listSky([], [], [])).toEqual([]);
  });
});

describe("describeChange", () => {
  const replace = (changed: typeof TEN_KM) => STARS.map((other) => (other.id === changed.id ? changed : other));

  it("annonce un palier atteint et ceux qu'il débloque", () => {
    // Arrange
    const after = replace({ ...TEN_KM, achievedAt: ACHIEVED_AT });

    // Act & Assert
    expect(describeChange(STARS, after, STAR_10KM)).toBe("« 10 km » atteint. 1 palier débloqué : Semi-marathon.");
  });

  it("annonce une validation annulée et les paliers verrouillés de nouveau", () => {
    // Arrange
    const after = replace({ ...FIVE_KM, achievedAt: null });

    // Act & Assert
    expect(describeChange(STARS, after, STAR_5KM)).toBe(
      "« 5 km » n'est plus atteint. 1 palier de nouveau verrouillé : 10 km.",
    );
  });

  it("met au pluriel quand plusieurs paliers sont débloqués", () => {
    // Arrange
    const croquisAfter10 = { ...CROQUIS, prerequisiteIds: [STAR_10KM] };
    const before = [FIVE_KM, TEN_KM, SEMI, croquisAfter10];
    const after = [FIVE_KM, { ...TEN_KM, achievedAt: ACHIEVED_AT }, SEMI, croquisAfter10];

    // Act & Assert
    expect(describeChange(before, after, STAR_10KM)).toBe(
      "« 10 km » atteint. 2 paliers débloqués : Semi-marathon, Premier croquis.",
    );
  });

  it("annonce une progression chiffrée, et le palier atteint quand elle touche le but", () => {
    // Arrange
    const savings = { ...CROQUIS, targetValue: 10, currentValue: 2, unit: "km" };
    const before = [FIVE_KM, TEN_KM, SEMI, savings];

    // Act & Assert
    expect(describeChange(before, [FIVE_KM, TEN_KM, SEMI, { ...savings, currentValue: 7.5 }], STAR_CROQUIS)).toBe(
      "« Premier croquis » : 7,5 sur 10 km.",
    );
    expect(
      describeChange(
        before,
        [FIVE_KM, TEN_KM, SEMI, { ...savings, currentValue: 10, achievedAt: ACHIEVED_AT }],
        STAR_CROQUIS,
      ),
    ).toBe("« Premier croquis » : 10 sur 10 km, atteint.");
  });

  it("annonce un palier créé, enregistré ou supprimé", () => {
    // Act & Assert
    expect(describeChange([FIVE_KM], [FIVE_KM, TEN_KM], STAR_10KM)).toBe("« 10 km » créé.");
    expect(describeChange(STARS, replace({ ...TEN_KM, title: "10 km route" }), STAR_10KM)).toBe(
      "« 10 km route » enregistré.",
    );
    expect(describeChange(STARS, [FIVE_KM, TEN_KM, CROQUIS], STAR_SEMI)).toBe("« Semi-marathon » supprimé.");
  });

  it("ne dit rien d'un palier inconnu", () => {
    // Act & Assert
    expect(describeChange(STARS, STARS, "inconnu")).toBe("");
  });
});
