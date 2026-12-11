import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HubEditor } from "../../components/sidebar/HubEditor";

/*
 * components/sidebar/HubEditor.tsx: the inline form that creates, renames or
 * deletes a centre in the sidebar. Driven with the keyboard as well as the mouse.
 */

function renderEditor(props: Partial<Parameters<typeof HubEditor>[0]> = {}) {
  const handlers = { onSave: vi.fn(), onCancel: vi.fn(), ...props };
  render(<HubEditor {...handlers} />);
  return handlers;
}

describe("HubEditor", () => {
  it("place le curseur dans le champ du nom, prérempli lors d'un renommage", () => {
    // Act
    renderEditor({ initialName: "Vie pro" });

    // Assert
    const input = screen.getByRole("textbox", { name: "Nom du centre" });
    expect(input).toHaveValue("Vie pro");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("maxLength", "40");
  });

  it("nomme le champ par une étiquette visible, qui reste quand le champ est rempli (RGAA 11.1)", () => {
    // Act
    renderEditor({ initialName: "Vie pro" });

    // Assert
    const input = screen.getByRole("textbox", { name: "Nom du centre" });
    const label = screen.getByText("Nom du centre");
    expect(label).toBeVisible();
    expect(label.closest("label")).toContainElement(input);
    expect(input).not.toHaveAttribute("aria-label");
    expect(input).toHaveAttribute("placeholder", "ex. Vie pro");
  });

  it("n'active le bouton OK qu'une fois un nom saisi", async () => {
    // Arrange
    const user = userEvent.setup();
    renderEditor();
    const ok = screen.getByRole("button", { name: "OK" });

    // Act & Assert
    expect(ok).toBeDisabled();
    await user.keyboard("   ");
    expect(ok).toBeDisabled();
    await user.keyboard("Sport");
    expect(ok).toBeEnabled();
  });

  it("enregistre le nom sans espaces autour avec la touche Entrée", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSave } = renderEditor();

    // Act
    await user.keyboard("  Vie pro  {Enter}");

    // Assert
    expect(onSave).toHaveBeenCalledWith("Vie pro");
  });

  it("n'enregistre rien quand le nom est vide", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onSave } = renderEditor();

    // Act
    await user.keyboard("   {Enter}");

    // Assert
    expect(onSave).not.toHaveBeenCalled();
  });

  it("se ferme avec la touche Échap", async () => {
    // Arrange
    const user = userEvent.setup();
    const { onCancel, onSave } = renderEditor({ initialName: "Vie pro" });

    // Act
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

  it("ne propose pas la suppression lors d'une création", () => {
    // Act
    renderEditor();

    // Assert
    expect(screen.queryByRole("button", { name: "Supprimer le centre" })).not.toBeInTheDocument();
  });

  it("demande une confirmation avant de supprimer un centre", async () => {
    // Arrange
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderEditor({ initialName: "Vie pro", onDelete });

    // Act
    await user.click(screen.getByRole("button", { name: "Supprimer le centre" }));

    // Assert
    expect(onDelete).not.toHaveBeenCalled();
    expect(
      screen.getByText("Ses domaines et leurs paliers retournent autour du centre principal."),
    ).toBeInTheDocument();

    // Act
    await user.click(screen.getByRole("button", { name: "Supprimer" }));

    // Assert
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("se parcourt au clavier dans l'ordre : nom, OK, Annuler, Supprimer", async () => {
    // Arrange
    const user = userEvent.setup();
    renderEditor({ initialName: "Vie pro", onDelete: vi.fn() });

    // Act & Assert
    expect(screen.getByRole("textbox", { name: "Nom du centre" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "OK" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Annuler" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Supprimer le centre" })).toHaveFocus();
  });
});
