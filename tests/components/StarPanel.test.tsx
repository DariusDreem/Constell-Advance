import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StarPanel } from "../../components/constellation/StarPanel";
import { computeStatuses } from "../../lib/constellation/status";
import type { Star } from "../../lib/constellation/types";
import { ACHIEVED_AT, DOMAIN_CREATIF, STAR_10KM, STAR_5KM, STAR_SEMI } from "../helpers/sky-fixtures";
import { DOMAINS, FIVE_KM, SEMI, STARS, TEN_KM } from "../helpers/sky-model";

/*
 * components/constellation/StarPanel.tsx: the window shown next to a selected
 * star. Its status (computed by lib/constellation/status.ts) decides which
 * action is offered; every action is reported to the workspace through a callback.
 */

function renderPanel(selected: Star, stars: Star[] = STARS) {
  const statuses = computeStatuses(stars);
  const handlers = {
    onClose: vi.fn(),
    onSelect: vi.fn(),
    onToggleAchieved: vi.fn(),
    onProgress: vi.fn(),
    onEdit: vi.fn(),
    onAddAfter: vi.fn(),
    onDelete: vi.fn(),
  };
  render(
    <StarPanel
      star={selected}
      status={statuses.get(selected.id) ?? "locked"}
      domains={DOMAINS}
      stars={stars}
      statuses={statuses}
      {...handlers}
    />,
  );
  return handlers;
}

describe("StarPanel", () => {
  describe("en-tête", () => {
    it("nomme la fenêtre d'après le palier et affiche son statut, ses domaines et son importance", () => {
      // Arrange
      const bridge = { ...SEMI, secondaryDomainId: DOMAIN_CREATIF, description: "En moins de 2 h" };

      // Act
      renderPanel(bridge, [FIVE_KM, TEN_KM, bridge]);

      // Assert
      const dialog = screen.getByRole("dialog", { name: "Palier : Semi-marathon" });
      expect(within(dialog).getByRole("heading", { level: 2, name: "Semi-marathon" })).toBeInTheDocument();
      expect(within(dialog).getByText("Verrouillée")).toBeInTheDocument();
      expect(within(dialog).getByText("Sport")).toBeInTheDocument();
      expect(within(dialog).getByText("Créatif")).toBeInTheDocument();
      expect(within(dialog).getByText("Palier majeur")).toBeInTheDocument();
      expect(within(dialog).getByText("En moins de 2 h")).toBeInTheDocument();
    });

    it("se ferme avec la touche Échap ou le bouton Fermer", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onClose } = renderPanel(TEN_KM);

      // Act
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: "Fermer" }));

      // Assert
      expect(onClose).toHaveBeenCalledTimes(2);
    });

    it("prend le focus à l'ouverture, pour que le clavier atteigne ses actions tout de suite", () => {
      // Act
      renderPanel(TEN_KM);

      // Assert
      expect(screen.getByRole("dialog", { name: "Palier : 10 km" })).toHaveFocus();
    });

    it.each([
      ["la touche Échap", "{Escape}"],
      ["le bouton Fermer", "{Tab}{Enter}"],
    ])("rend le focus à son étoile quand on la ferme avec %s", async (_, keys) => {
      // Arrange
      const user = userEvent.setup();
      render(<button type="button" data-star-id={STAR_10KM}>10 km, Accessible</button>);
      renderPanel(TEN_KM);

      // Act
      await user.keyboard(keys);

      // Assert
      expect(screen.getByRole("button", { name: "10 km, Accessible" })).toHaveFocus();
    });

    it("laisse le focus où il est quand Échap ferme la fenêtre depuis ailleurs", async () => {
      // Arrange
      const user = userEvent.setup();
      render(<button type="button">Ailleurs</button>);
      render(<button type="button" data-star-id={STAR_10KM}>10 km, Accessible</button>);
      const { onClose } = renderPanel(TEN_KM);
      screen.getByRole("button", { name: "Ailleurs" }).focus();

      // Act
      await user.keyboard("{Escape}");

      // Assert
      expect(onClose).toHaveBeenCalledOnce();
      expect(screen.getByRole("button", { name: "Ailleurs" })).toHaveFocus();
    });

    it("devient une région de la page quand elle s'ouvre dans la vue en liste", () => {
      // Arrange
      const statuses = computeStatuses(STARS);

      // Act
      render(
        <StarPanel
          inline
          star={TEN_KM}
          status="available"
          domains={DOMAINS}
          stars={STARS}
          statuses={statuses}
          onClose={vi.fn()}
          onSelect={vi.fn()}
          onToggleAchieved={vi.fn()}
          onProgress={vi.fn()}
          onEdit={vi.fn()}
          onAddAfter={vi.fn()}
          onDelete={vi.fn()}
        />,
      );

      // Assert
      expect(screen.getByRole("region", { name: "Palier : 10 km" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  describe("validation selon le statut", () => {
    it("propose de valider un palier accessible", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onToggleAchieved } = renderPanel(TEN_KM);
      expect(screen.getByText("Accessible")).toBeInTheDocument();

      // Act
      await user.click(screen.getByRole("button", { name: "Valider ce palier" }));

      // Assert
      expect(onToggleAchieved).toHaveBeenCalledOnce();
    });

    it("affiche la date d'un palier atteint et permet d'annuler la validation", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onToggleAchieved } = renderPanel(FIVE_KM, [FIVE_KM]);

      // Act
      await user.click(screen.getByRole("button", { name: "Annuler la validation" }));

      // Assert
      expect(screen.getByText("Atteinte")).toBeInTheDocument();
      expect(screen.getByText("Atteint le 8 décembre 2026")).toBeInTheDocument();
      expect(onToggleAchieved).toHaveBeenCalledOnce();
    });

    it("explique pourquoi un palier atteint ne peut pas être annulé quand d'autres en dépendent", () => {
      // Arrange
      const tenKmDone = { ...TEN_KM, achievedAt: ACHIEVED_AT };

      // Act
      renderPanel(FIVE_KM, [FIVE_KM, tenKmDone]);

      // Assert
      expect(screen.queryByRole("button", { name: "Annuler la validation" })).not.toBeInTheDocument();
      expect(screen.getByText("Pour annuler ce palier, annule d'abord : 10 km.")).toBeInTheDocument();
    });

    it("liste ce qu'il reste à atteindre pour un palier verrouillé, sans bouton de validation", () => {
      // Act
      renderPanel(SEMI);

      // Assert
      expect(screen.getByText("Atteins d'abord : 10 km.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Valider ce palier" })).not.toBeInTheDocument();
    });
  });

  describe("prérequis et paliers débloqués", () => {
    it("liste les prérequis et les paliers débloqués avec leur statut", () => {
      // Act
      renderPanel(TEN_KM);

      // Assert
      expect(screen.getByRole("heading", { level: 3, name: "Prérequis" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 3, name: "Débloque" })).toBeInTheDocument();
      expect(within(screen.getByRole("button", { name: /^5 km/ })).getByText("Atteinte")).toBeInTheDocument();
      expect(
        within(screen.getByRole("button", { name: /^Semi-marathon/ })).getByText("Verrouillée"),
      ).toBeInTheDocument();
    });

    it("sélectionne le palier cliqué dans une liste", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect } = renderPanel(TEN_KM);

      // Act
      await user.click(screen.getByRole("button", { name: /^5 km/ }));
      await user.click(screen.getByRole("button", { name: /^Semi-marathon/ }));

      // Assert
      expect(onSelect.mock.calls).toEqual([[STAR_5KM], [STAR_SEMI]]);
    });

    it("n'affiche aucune liste pour un palier isolé", () => {
      // Act
      renderPanel(FIVE_KM, [FIVE_KM]);

      // Assert
      expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    });
  });

  describe("objectif chiffré", () => {
    const savings = { ...TEN_KM, targetValue: 15000, currentValue: 7500, unit: "€" };

    it("affiche la progression en texte et dans une barre accessible", () => {
      // Act
      renderPanel(savings, [FIVE_KM, savings]);

      // Assert
      expect(screen.getByText("7 500 / 15 000 €")).toBeInTheDocument();
      expect(screen.getByText("50 %")).toBeInTheDocument();
      const bar = screen.getByRole("progressbar");
      expect(bar).toHaveAttribute("aria-valuenow", "50");
      expect(bar).toHaveAttribute("aria-valuemin", "0");
      expect(bar).toHaveAttribute("aria-valuemax", "100");
      expect(screen.getByRole("textbox", { name: "Valeur actuelle" })).toHaveValue("7500");
    });

    it("envoie la nouvelle valeur, écrite à la française, avec la touche Entrée", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onProgress } = renderPanel(savings, [FIVE_KM, savings]);
      const field = screen.getByRole("textbox", { name: "Valeur actuelle" });

      // Act
      await user.clear(field);
      await user.type(field, "12 000,5{Enter}");

      // Assert
      expect(onProgress).toHaveBeenCalledWith(12000.5);
    });

    it.each(["-3", "beaucoup", ""])("refuse la valeur « %s » et demande un nombre positif", async (typed) => {
      // Arrange
      const user = userEvent.setup();
      const { onProgress } = renderPanel(savings, [FIVE_KM, savings]);
      const field = screen.getByRole("textbox", { name: "Valeur actuelle" });

      // Act
      await user.clear(field);
      if (typed) await user.type(field, typed);
      await user.click(screen.getByRole("button", { name: "Mettre à jour" }));

      // Assert
      expect(screen.getByRole("alert")).toHaveTextContent("Entre un nombre positif.");
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription("Entre un nombre positif.");
      expect(onProgress).not.toHaveBeenCalled();
    });

    it("efface le message d'erreur après une valeur correcte", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onProgress } = renderPanel(savings, [FIVE_KM, savings]);
      const field = screen.getByRole("textbox", { name: "Valeur actuelle" });
      await user.clear(field);
      await user.type(field, "-1{Enter}");

      // Act
      await user.clear(field);
      await user.type(field, "0{Enter}");

      // Assert
      expect(screen.queryByText("Entre un nombre positif.")).not.toBeInTheDocument();
      expect(field).toBeValid();
      expect(field).not.toHaveAccessibleDescription();
      expect(onProgress).toHaveBeenCalledWith(0);
    });

    it("n'affiche pas de progression pour un palier sans objectif chiffré", () => {
      // Act
      renderPanel(TEN_KM);

      // Assert
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Valeur actuelle" })).not.toBeInTheDocument();
    });
  });

  describe("actions du bas", () => {
    it("ouvre la modification et la création du palier suivant", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onEdit, onAddAfter } = renderPanel(TEN_KM);

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier" }));
      await user.click(screen.getByRole("button", { name: "Palier suivant" }));

      // Assert
      expect(onEdit).toHaveBeenCalledOnce();
      expect(onAddAfter).toHaveBeenCalledOnce();
    });

    it("demande une confirmation avant de supprimer le palier", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onDelete } = renderPanel(TEN_KM);

      // Act
      await user.click(screen.getByRole("button", { name: "Supprimer ce palier" }));

      // Assert
      expect(onDelete).not.toHaveBeenCalled();

      // Act
      await user.click(screen.getByRole("button", { name: "Supprimer ?" }));

      // Assert
      expect(onDelete).toHaveBeenCalledOnce();
    });
  });

  it("utilise l'identifiant du palier sélectionné, pas celui d'un autre", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSelect } = renderPanel(SEMI);

    // Act
    await user.click(screen.getByRole("button", { name: /^10 km/ }));

    // Assert
    expect(onSelect).toHaveBeenCalledWith(STAR_10KM);
  });
});
