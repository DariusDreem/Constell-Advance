import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StarForm, type StarFormRequest } from "../../components/constellation/StarForm";
import { ACHIEVED_AT, CREATED_AT, DOMAIN_CREATIF, DOMAIN_SPORT, STAR_5KM, STAR_NEW } from "../helpers/sky-fixtures";
import { CROQUIS, DOMAINS, FIVE_KM, STARS, STAR_CROQUIS, TEN_KM } from "../helpers/sky-model";

/*
 * components/constellation/StarForm.tsx: the modal form that creates or edits a
 * milestone. The star it sends must pass lib/validation.ts (starSchema); errors
 * are announced in an alert.
 *
 * Note: the "Importance" choice and the prerequisite list sit inside <label>
 * elements that hold several controls, which gives the first radio and the
 * first checkbox a wrong accessible name. These tests reach them by position or
 * by their own label, and the defect is left to the accessibility work (lot 5).
 */

const NOW = "2026-12-10T09:00:00.000Z";

function renderForm(request: StarFormRequest = {}, stars = STARS) {
  const handlers = { onSubmit: vi.fn(), onCancel: vi.fn() };
  const { unmount } = render(<StarForm request={request} domains={DOMAINS} stars={stars} {...handlers} />);
  return { ...handlers, unmount };
}

const titleField = () => screen.getByRole("textbox", { name: "Titre" });
const tierRadios = () => screen.getAllByRole("radio");
const submitButton = (name = "Créer le palier") => screen.getByRole("button", { name });

describe("StarForm", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
    vi.spyOn(crypto, "randomUUID").mockReturnValue(STAR_NEW as ReturnType<typeof crypto.randomUUID>);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("création", () => {
    it("ouvre une fenêtre modale nommée, le curseur dans le titre", () => {
      // Act
      renderForm();

      // Assert
      const dialog = screen.getByRole("dialog", { name: "Nouveau palier" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(titleField()).toHaveFocus();
      expect(titleField()).toBeRequired();
      expect(screen.getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_SPORT);
      expect(tierRadios()[0]).toBeChecked();
    });

    it("n'active la création qu'une fois un titre saisi", async () => {
      // Arrange
      const user = userEvent.setup();
      renderForm();

      // Act & Assert
      expect(submitButton()).toBeDisabled();
      await user.type(titleField(), "   ");
      expect(submitButton()).toBeDisabled();
      await user.type(titleField(), "Nager 1 km");
      expect(submitButton()).toBeEnabled();
    });

    it("crée un palier complet à partir des champs saisis", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();

      // Act
      await user.type(titleField(), "  Courir un marathon  ");
      await user.type(screen.getByRole("textbox", { name: /^Description/ }), "Avant mes 30 ans");
      await user.selectOptions(screen.getByRole("combobox", { name: /^Second domaine/ }), "Créatif");
      await user.click(tierRadios()[1]);
      await user.click(screen.getByLabelText("5 km"));
      await user.click(submitButton());

      // Assert
      expect(onSubmit).toHaveBeenCalledWith({
        id: STAR_NEW,
        domainId: DOMAIN_SPORT,
        secondaryDomainId: DOMAIN_CREATIF,
        title: "Courir un marathon",
        description: "Avant mes 30 ans",
        tier: "major",
        achievedAt: null,
        currentValue: null,
        targetValue: null,
        unit: null,
        createdAt: NOW,
        prerequisiteIds: [STAR_5KM],
      });
    });

    it("préremplit le domaine et le prérequis pour « Palier suivant »", () => {
      // Act
      renderForm({ domainId: DOMAIN_CREATIF, prerequisiteIds: [STAR_CROQUIS] });

      // Assert
      expect(screen.getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_CREATIF);
      expect(screen.getByLabelText("Premier croquis")).toBeChecked();
      expect(screen.getByLabelText("5 km")).not.toBeChecked();
    });

    it("présente d'abord les prérequis du domaine choisi", () => {
      // Act
      renderForm({ domainId: DOMAIN_CREATIF });

      // Assert
      const [, ...prerequisites] = screen.getAllByRole("checkbox"); // the first one is the numeric goal
      expect(prerequisites[0]).toBe(screen.getByLabelText("Premier croquis"));
      expect(prerequisites).toHaveLength(4);
    });

    it("signale un prérequis déjà inclus par un autre prérequis coché", async () => {
      // Arrange
      const user = userEvent.setup();
      renderForm();

      // Act
      await user.click(screen.getByLabelText("5 km"));
      await user.click(screen.getByLabelText("10 km"));

      // Assert
      expect(screen.getByLabelText(/^5 km/)).toBeChecked();
      expect(screen.getByText("inclus via « 10 km »")).toBeInTheDocument();
    });

    it("décoche un prérequis cliqué une seconde fois", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await user.type(titleField(), "Trail");

      // Act
      await user.click(screen.getByLabelText("10 km"));
      await user.click(screen.getByLabelText("10 km"));
      await user.click(submitButton());

      // Assert
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ prerequisiteIds: [] }));
    });
  });

  describe("domaines", () => {
    it("ne propose pas le domaine principal comme second domaine", () => {
      // Act
      renderForm();

      // Assert
      const secondary = screen.getByRole("combobox", { name: /^Second domaine/ });
      const options = within(secondary).getAllByRole("option").map((option) => option.textContent);
      expect(options).toEqual(["Aucun", "Créatif"]);
    });

    it("retire le second domaine quand il devient le domaine principal", async () => {
      // Arrange
      const user = userEvent.setup();
      renderForm();
      const secondary = screen.getByRole("combobox", { name: /^Second domaine/ });
      await user.selectOptions(secondary, "Créatif");

      // Act
      await user.selectOptions(screen.getByRole("combobox", { name: "Domaine" }), "Créatif");

      // Assert
      expect(secondary).toHaveValue("");
    });
  });

  describe("objectif chiffré", () => {
    it("affiche les champs de l'objectif quand la case est cochée", async () => {
      // Arrange
      const user = userEvent.setup();
      renderForm();
      expect(screen.queryByRole("textbox", { name: "Objectif" })).not.toBeInTheDocument();

      // Act
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));

      // Assert
      expect(screen.getByRole("textbox", { name: "Objectif" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Actuel" })).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Unité" })).toHaveAttribute("maxLength", "12");
    });

    it("lit les nombres écrits à la française", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await user.type(titleField(), "Épargner");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));

      // Act
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "15 000");
      await user.type(screen.getByRole("textbox", { name: "Actuel" }), "7 500,5");
      await user.type(screen.getByRole("textbox", { name: "Unité" }), "€");
      await user.click(submitButton());

      // Assert
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ targetValue: 15000, currentValue: 7500.5, unit: "€" }),
      );
    });

    it("compte une valeur actuelle vide comme zéro, sans unité", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await user.type(titleField(), "Lire 12 livres");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));

      // Act
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "12");
      await user.click(submitButton());

      // Assert
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ targetValue: 12, currentValue: 0, unit: null }),
      );
    });

    it("refuse un objectif qui n'est pas un nombre et le dit dans une alerte", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await user.type(titleField(), "Épargner");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));

      // Act
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "beaucoup");
      await user.click(submitButton());

      // Assert
      expect(screen.getByRole("alert")).toHaveTextContent(
        "L'objectif et la valeur actuelle doivent être des nombres.",
      );
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("affiche le message du schéma de validation quand l'objectif vaut zéro", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await user.type(titleField(), "Épargner");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));

      // Act
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "0");
      await user.click(submitButton());

      // Assert
      expect(screen.getByRole("alert")).toHaveTextContent("L'objectif doit être supérieur à zéro.");
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe("modification", () => {
    it("reprend les valeurs du palier et garde son identifiant et ses dates", async () => {
      // Arrange
      const user = userEvent.setup();
      const goal = { ...CROQUIS, description: "Au crayon", targetValue: 10, currentValue: 4, unit: "pages" };
      const { onSubmit } = renderForm({ star: goal }, [...STARS.filter((s) => s.id !== STAR_CROQUIS), goal]);

      // Assert
      expect(screen.getByRole("dialog", { name: "Modifier le palier" })).toBeInTheDocument();
      expect(titleField()).toHaveValue("Premier croquis");
      expect(screen.getByRole("textbox", { name: /^Description/ })).toHaveValue("Au crayon");
      expect(screen.getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_CREATIF);
      expect(screen.getByRole("textbox", { name: "Objectif" })).toHaveValue("10");
      expect(screen.getByRole("textbox", { name: "Actuel" })).toHaveValue("4");

      // Act
      await user.clear(titleField());
      await user.type(titleField(), "Carnet de croquis");
      await user.click(submitButton("Enregistrer"));

      // Assert
      expect(onSubmit).toHaveBeenCalledWith({
        ...goal,
        title: "Carnet de croquis",
        id: STAR_CROQUIS,
        createdAt: CREATED_AT,
      });
    });

    it("ne propose pas le palier comme son propre prérequis", () => {
      // Act
      renderForm({ star: TEN_KM });

      // Assert
      expect(screen.queryByLabelText("10 km")).not.toBeInTheDocument();
      expect(screen.getByLabelText(/^5 km/)).toBeChecked();
    });

    it("bloque un prérequis qui créerait une boucle", () => {
      // Act
      renderForm({ star: TEN_KM });

      // Assert
      const semi = screen.getByLabelText("Semi-marathon");
      expect(semi).toBeDisabled();
      expect(semi.closest("label")).toHaveAttribute("title", "Ce palier dépend déjà de celui que tu modifies.");
      expect(screen.getByLabelText("Premier croquis")).toBeEnabled();
    });

    it("bloque, pour un palier atteint, les nouveaux prérequis non atteints", () => {
      // Arrange
      const achievedCroquis = { ...CROQUIS, achievedAt: ACHIEVED_AT };

      // Act
      renderForm({ star: achievedCroquis }, [FIVE_KM, TEN_KM, achievedCroquis]);

      // Assert
      const tenKm = screen.getByLabelText("10 km");
      expect(tenKm).toBeDisabled();
      expect(tenKm.closest("label")).toHaveAttribute(
        "title",
        "Ce palier est atteint : ses nouveaux prérequis doivent l'être aussi.",
      );
      expect(screen.getByLabelText(/^5 km/)).toBeEnabled();
    });

    it("bloque d'abord la boucle quand les deux raisons s'appliquent", () => {
      // Act
      renderForm({ star: FIVE_KM });

      // Assert
      expect(screen.getByLabelText("10 km").closest("label")).toHaveAttribute(
        "title",
        "Ce palier dépend déjà de celui que tu modifies.",
      );
    });
  });

  describe("fermeture", () => {
    it("se ferme avec la touche Échap", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onCancel, onSubmit } = renderForm();

      // Act
      await user.keyboard("{Escape}");

      // Assert
      expect(onCancel).toHaveBeenCalledOnce();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("se ferme avec les boutons Fermer et Annuler", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onCancel } = renderForm();

      // Act
      await user.click(screen.getByRole("button", { name: "Fermer" }));
      await user.click(screen.getByRole("button", { name: "Annuler" }));

      // Assert
      expect(onCancel).toHaveBeenCalledTimes(2);
    });

    it("se ferme d'un clic sur le fond, pas d'un clic dans la fenêtre", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onCancel } = renderForm();
      const dialog = screen.getByRole("dialog");

      // Act
      await user.pointer({ keys: "[MouseLeft]", target: titleField() });

      // Assert
      expect(onCancel).not.toHaveBeenCalled();

      // Act
      await user.pointer({ keys: "[MouseLeft]", target: dialog.parentElement as HTMLElement });

      // Assert
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it("cesse d'écouter Échap une fois fermé", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onCancel, unmount } = renderForm();

      // Act
      unmount();
      await user.keyboard("{Escape}");

      // Assert
      expect(onCancel).not.toHaveBeenCalled();
    });
  });
});
