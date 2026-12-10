import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SkyList } from "../../components/constellation/SkyList";
import { computeStatuses } from "../../lib/constellation/status";
import type { Domain, Hub, Star } from "../../lib/constellation/types";
import { DOMAIN_CREATIF, DOMAIN_SPORT, HUB_ALICE, STAR_10KM, STAR_5KM } from "../helpers/sky-fixtures";
import { CREATIF, DOMAINS, SPORT, STARS, star } from "../helpers/sky-model";

/*
 * components/constellation/SkyList.tsx: the sky as a list, its accessible
 * equivalent. Same scenario as the sky: 5 km achieved, 10 km available, a
 * locked half marathon (major), and a sketch in the « Créatif » domain.
 */

interface Options {
  hubs?: Hub[];
  domains?: Domain[];
  stars?: Star[];
  selectedId?: string | null;
}

function renderList({ hubs = [], domains = DOMAINS, stars = STARS, selectedId = null }: Options = {}) {
  const onSelect = vi.fn<(id: string | null) => void>();
  const onCreateInDomain = vi.fn<(domainId: string) => void>();
  render(
    <SkyList
      hubs={hubs}
      domains={domains}
      stars={stars}
      statuses={computeStatuses(stars)}
      selectedId={selectedId}
      onSelect={onSelect}
      onCreateInDomain={onCreateInDomain}
      panel={<section aria-label="Fenêtre du palier">Détails</section>}
    />,
  );
  return { onSelect, onCreateInDomain };
}

const domainSection = (name: string) => screen.getByRole("region", { name });

describe("SkyList", () => {
  describe("structure", () => {
    it("titre la liste et résume l'avancée de tout le ciel", () => {
      // Act
      renderList();

      // Assert
      expect(screen.getByRole("heading", { level: 2, name: "Liste des paliers" })).toHaveAttribute("tabindex", "-1");
      expect(
        screen.getByText("1 atteint, 2 accessibles, 1 verrouillé, sur 4 paliers."),
      ).toBeInTheDocument();
    });

    it("donne à chaque domaine un titre, son avancée et ses paliers du premier au dernier pas", () => {
      // Act
      renderList();

      // Assert
      const sport = domainSection("Sport");
      expect(within(sport).getByRole("heading", { level: 3, name: "Sport" })).toBeInTheDocument();
      expect(within(sport).getByText("1 sur 3 paliers atteint")).toBeInTheDocument();
      expect(within(sport).getAllByRole("button", { expanded: false }).map((button) => button.textContent)).toEqual([
        "5 km Atteinte",
        "10 km Accessible",
        "Semi-marathon Verrouillée",
      ]);
    });

    it("annonce chaque palier par son titre et son statut, et le décrit comme le dessin", () => {
      // Act
      renderList();

      // Assert
      const semi = screen.getByRole("button", { name: "Semi-marathon, Verrouillée" });
      expect(semi).toHaveAccessibleDescription("Palier majeur · après 10 km");
      // The visible words are those of the name, in the same order (WCAG 2.5.3).
      expect(semi).toHaveTextContent(/^Semi-marathon Verrouillée$/);
      expect(screen.getByRole("button", { name: "5 km, Atteinte" })).toHaveAccessibleDescription("Palier");
    });

    it("dit la progression d'un objectif chiffré et le second domaine d'une étoile pont", () => {
      // Arrange
      const bridge = star("pont", "Courir pour peindre", {
        secondaryDomainId: DOMAIN_CREATIF,
        currentValue: 3,
        targetValue: 12,
        unit: "toiles",
      });

      // Act
      renderList({ stars: [bridge] });

      // Assert
      expect(screen.getByRole("button", { name: "Courir pour peindre, Accessible" })).toHaveAccessibleDescription(
        "Palier · aussi dans Créatif · 3 sur 12 toiles",
      );
    });

    it("regroupe les domaines sous le titre de leur centre quand le ciel en a plusieurs", () => {
      // Arrange
      const hubs: Hub[] = [{ id: HUB_ALICE, name: "Vie pro", position: 0 }];

      // Act
      renderList({ hubs, domains: [SPORT, { ...CREATIF, hubId: HUB_ALICE }] });

      // Assert
      expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
        "Centre Principal",
        "Centre Vie pro",
      ]);
      const pro = screen.getByRole("region", { name: "Centre Vie pro" });
      expect(within(pro).getByRole("heading", { level: 4, name: "Créatif" })).toBeInTheDocument();
    });
  });

  describe("ciel vide", () => {
    it("guide vers le premier domaine", () => {
      // Act
      renderList({ domains: [], stars: [] });

      // Assert
      expect(screen.getByText("Aucun palier pour l'instant.")).toBeInTheDocument();
      expect(
        screen.getByText("Ton ciel est encore vide : crée ton premier domaine dans le panneau de gauche."),
      ).toBeInTheDocument();
    });

    it("signale un domaine sans palier", () => {
      // Act
      renderList({ stars: STARS.filter((other) => other.domainId === DOMAIN_SPORT) });

      // Assert
      expect(within(domainSection("Créatif")).getByText("Aucun palier dans ce domaine.")).toBeInTheDocument();
    });
  });

  describe("actions", () => {
    it("ouvre un palier au clavier, dans l'ordre de la liste", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect } = renderList();

      // Act: first stop is the « add » button of Sport, then its stars in order.
      await user.tab();
      await user.tab();
      await user.tab();
      await user.keyboard("{Enter}");

      // Assert
      expect(screen.getByRole("button", { name: "10 km, Accessible" })).toHaveFocus();
      expect(onSelect).toHaveBeenCalledWith(STAR_10KM);
    });

    it("montre la fenêtre du palier ouvert juste sous lui, et la referme d'un second appui", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect } = renderList({ selectedId: STAR_5KM });
      const open = screen.getByRole("button", { name: "5 km, Atteinte" });

      // Assert
      expect(open).toHaveAttribute("aria-expanded", "true");
      const panel = document.getElementById(open.getAttribute("aria-controls") as string);
      expect(panel).toContainElement(screen.getByRole("region", { name: "Fenêtre du palier" }));
      expect(open.closest("li")).toContainElement(panel);

      // Act
      await user.click(open);

      // Assert
      expect(onSelect).toHaveBeenCalledWith(null);
    });

    it("ajoute un palier dans le domaine choisi", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onCreateInDomain } = renderList();

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un palier à Créatif" }));

      // Assert
      expect(onCreateInDomain).toHaveBeenCalledWith(DOMAIN_CREATIF);
    });
  });
});
