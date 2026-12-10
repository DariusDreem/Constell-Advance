import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DomainEditor } from "../../components/sidebar/DomainEditor";
import { DOMAIN_COLORS } from "../../lib/constellation/palette";

/*
 * components/sidebar/DomainEditor.tsx: the inline form that creates or edits a
 * domain (name, colour, centre) and deletes it after a confirmation.
 */

const [VIOLET, CIEL, AMBRE] = DOMAIN_COLORS;
const HUBS = [
  { id: "", name: "Principal" },
  { id: "hub-pro", name: "Vie pro" },
];

function renderEditor(props: Partial<Parameters<typeof DomainEditor>[0]> = {}) {
  const handlers = { onSave: vi.fn(), onCancel: vi.fn() };
  render(<DomainEditor initialColor={VIOLET} {...handlers} {...props} />);
  return { ...handlers, ...props };
}

describe("DomainEditor", () => {
  it("place le curseur dans le champ du nom, prérempli lors d'une modification", () => {
    // Act
    renderEditor({ initialName: "Sport" });

    // Assert
    const input = screen.getByRole("textbox", { name: "Nom du domaine" });
    expect(input).toHaveValue("Sport");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("maxLength", "40");
  });

  it("propose les huit couleurs de la palette, la couleur actuelle cochée", () => {
    // Act
    renderEditor({ initialColor: CIEL });

    // Assert
    const group = screen.getByRole("radiogroup", { name: "Couleur du domaine" });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(DOMAIN_COLORS.length);
    expect(screen.getByRole("radio", { name: `Couleur ${CIEL}` })).toBeChecked();
    expect(screen.getByRole("radio", { name: `Couleur ${VIOLET}` })).not.toBeChecked();
  });

  it("enregistre le nom sans espaces autour et la couleur choisie", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSave } = renderEditor();

    // Act
    await user.keyboard("  Créatif  ");
    await user.click(screen.getByRole("radio", { name: `Couleur ${AMBRE}` }));
    await user.click(screen.getByRole("button", { name: "OK" }));

    // Assert
    expect(screen.getByRole("radio", { name: `Couleur ${AMBRE}` })).toBeChecked();
    expect(onSave).toHaveBeenCalledWith({ name: "Créatif", color: AMBRE, hubKey: "" });
  });

  it("refuse un nom vide : OK désactivé et Entrée sans effet", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSave } = renderEditor();

    // Act
    await user.keyboard("   {Enter}");

    // Assert
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("n'affiche pas le choix du centre quand il n'y a qu'un centre", () => {
    // Act
    renderEditor({ hubOptions: [HUBS[0]] });

    // Assert
    expect(screen.queryByRole("combobox", { name: "Centre" })).not.toBeInTheDocument();
  });

  it("permet de déplacer le domaine vers un autre centre", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSave } = renderEditor({ initialName: "Sport", hubOptions: HUBS, initialHubId: "" });
    const select = screen.getByRole("combobox", { name: "Centre" });

    // Act
    await user.selectOptions(select, "Vie pro");
    await user.click(screen.getByRole("button", { name: "OK" }));

    // Assert
    expect(select).toHaveValue("hub-pro");
    expect(onSave).toHaveBeenCalledWith({ name: "Sport", color: VIOLET, hubKey: "hub-pro" });
  });

  it("se ferme avec la touche Échap, quel que soit le champ actif", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onCancel, onSave } = renderEditor({ initialName: "Sport" });

    // Act
    await user.click(screen.getByRole("radio", { name: `Couleur ${CIEL}` }));
    await user.keyboard("{Escape}");

    // Assert
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("se ferme avec le bouton Annuler", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onCancel } = renderEditor();

    // Act
    await user.click(screen.getByRole("button", { name: "Annuler" }));

    // Assert
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("demande une confirmation avant de supprimer le domaine et ses paliers", async () => {
    // Arrange
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderEditor({ initialName: "Sport", onDelete });

    // Act
    await user.click(screen.getByRole("button", { name: "Supprimer le domaine" }));

    // Assert
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText("Les paliers de ce domaine seront supprimés aussi.")).toBeInTheDocument();

    // Act
    await user.click(screen.getByRole("button", { name: "Supprimer" }));

    // Assert
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("ne propose pas la suppression lors d'une création", () => {
    // Act
    renderEditor();

    // Assert
    expect(screen.queryByRole("button", { name: "Supprimer le domaine" })).not.toBeInTheDocument();
  });
});
