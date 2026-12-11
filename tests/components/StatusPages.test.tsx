import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ErrorPage from "../../app/error";
import NotFound, { metadata } from "../../app/not-found";

/*
 * app/not-found.tsx and app/error.tsx: the pages shown for an unknown address
 * and for a page that fails. Before them, Next.js showed its own 404 page, in
 * English, without <main>: the "Aller au contenu" link of the layout led
 * nowhere (defect D5 of docs/grille-rgaa.md).
 */

describe("page 404", () => {
  it("est en français, avec un titre de page et un titre principal", () => {
    // Act
    render(<NotFound />);

    // Assert
    expect(metadata.title).toBe("Page introuvable · Constellation");
    expect(screen.getByRole("heading", { level: 1, name: "Cette page n'existe pas" })).toBeInTheDocument();
    expect(screen.queryByText(/could not be found/i)).not.toBeInTheDocument();
  });

  it("donne au lien d'évitement sa cible, le contenu principal", () => {
    // Act
    render(<NotFound />);

    // Assert
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    expect(screen.getByRole("main")).toHaveAttribute("tabIndex", "-1");
  });

  it("ramène au ciel", () => {
    // Act
    render(<NotFound />);

    // Assert
    expect(screen.getByRole("link", { name: "Retour au ciel" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Constellation, accueil" })).toHaveAttribute("href", "/");
  });
});

describe("page d'erreur", () => {
  const failure = (message: string, digest?: string) => Object.assign(new Error(message), digest ? { digest } : {});

  it("est en français, dans le contenu principal", () => {
    // Act
    render(<ErrorPage error={failure("boom")} retry={vi.fn()} />);

    // Assert
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    expect(screen.getByRole("heading", { level: 1, name: "Une erreur est survenue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au ciel" })).toHaveAttribute("href", "/");
  });

  it("relance l'affichage de la page avec « Réessayer »", async () => {
    // Arrange
    const user = userEvent.setup();
    const retry = vi.fn();
    render(<ErrorPage error={failure("boom")} retry={retry} />);

    // Act
    await user.click(screen.getByRole("button", { name: "Réessayer" }));

    // Assert
    expect(retry).toHaveBeenCalledOnce();
  });

  it("ne montre jamais le message de l'erreur, seulement sa référence dans les journaux", () => {
    // Act
    render(<ErrorPage error={failure("secret: SELECT * FROM stars", "4185305021")} retry={vi.fn()} />);

    // Assert
    expect(screen.queryByText(/SELECT/)).not.toBeInTheDocument();
    expect(screen.getByText("Référence de l'erreur : 4185305021")).toBeInTheDocument();
  });

  it("se passe de référence quand l'erreur n'en a pas, ou n'est pas une Error", () => {
    // Act
    const { unmount } = render(<ErrorPage error={failure("boom")} retry={vi.fn()} />);

    // Assert
    expect(screen.queryByText(/Référence/)).not.toBeInTheDocument();

    // Act
    unmount();
    render(<ErrorPage error="une chaîne" retry={vi.fn()} />);

    // Assert
    expect(screen.queryByText(/Référence/)).not.toBeInTheDocument();
  });
});
