import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage, { metadata as accountMetadata } from "../../app/compte/page";
import AccountDeletedPage, { metadata as deletedMetadata } from "../../app/compte/supprime/page";
import PrivacyPage, { metadata as privacyMetadata } from "../../app/confidentialite/page";
import { CONTROLLER, SENT_EMAILS_KEPT, SUPABASE_LOGS_KEPT, VERCEL_LOGS_KEPT } from "../../lib/privacy";
import { ALICE } from "../helpers/sky-fixtures";

/*
 * app/compte, app/compte/supprime and app/confidentialite: who sees which
 * page, and what the privacy page must say (GDPR, articles 13 and 14).
 */

/** Next.js's redirect() throws to stop the render (bundled docs: functions/redirect.md). */
class Redirected extends Error {}
const navigation = vi.hoisted(() => ({ redirect: vi.fn<(url: string) => never>() }));
vi.mock("next/navigation", () => navigation);
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/actions/account", () => ({ deleteAccount: vi.fn() }));

const supabaseServer = vi.hoisted(() => ({ createClient: vi.fn(), getSessionUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => supabaseServer);

beforeEach(() => {
  vi.resetAllMocks();
  navigation.redirect.mockImplementation((url) => {
    throw new Redirected(url);
  });
  supabaseServer.createClient.mockResolvedValue({});
  supabaseServer.getSessionUser.mockResolvedValue(null);
});

describe("/compte", () => {
  it("montre son compte à l'utilisateur connecté", async () => {
    // Arrange
    supabaseServer.getSessionUser.mockResolvedValue(ALICE);

    // Act
    render(await AccountPage());

    // Assert
    expect(accountMetadata.title).toBe("Mon compte · Constellation");
    expect(screen.getByText(ALICE.email)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exporter mes données" })).toBeEnabled();
  });

  it("envoie un visiteur se connecter", async () => {
    // Act & Assert
    await expect(AccountPage()).rejects.toThrow("/login");
  });

  it("s'affiche, actions désactivées, sur un site sans comptes", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(null);

    // Act
    render(await AccountPage());

    // Assert
    expect(screen.getByRole("button", { name: "Exporter mes données" })).toBeDisabled();
  });
});

describe("/compte/supprime", () => {
  it("confirme la suppression et ramène au ciel", async () => {
    // Act
    render(await AccountDeletedPage());

    // Assert
    expect(deletedMetadata.title).toBe("Compte supprimé · Constellation");
    expect(screen.getByRole("heading", { level: 1, name: "Ton compte est supprimé" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour au ciel" })).toHaveAttribute("href", "/");
  });

  it("ne dit pas « supprimé » à quelqu'un qui est encore connecté", async () => {
    // Arrange
    supabaseServer.getSessionUser.mockResolvedValue(ALICE);

    // Act & Assert
    await expect(AccountDeletedPage()).rejects.toThrow("/compte");
  });
});

describe("/confidentialite", () => {
  it("dit qui est responsable et comment le joindre", () => {
    // Act
    render(<PrivacyPage />);

    // Assert
    expect(privacyMetadata.title).toBe("Confidentialité · Constellation");
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    expect(screen.getByRole("main")).toHaveTextContent(CONTROLLER.name);
    expect(screen.getByRole("link", { name: CONTROLLER.email })).toHaveAttribute(
      "href",
      `mailto:${CONTROLLER.email}`,
    );
  });

  it("couvre les données, les hébergeurs, les cookies et les droits", () => {
    // Act
    render(<PrivacyPage />);

    // Assert
    const headings = (level: number) => screen.getAllByRole("heading", { level }).map((h) => h.textContent);
    expect(headings(1)).toEqual(["Confidentialité"]);
    expect(headings(2)).toEqual([
      "Qui est responsable",
      "Ce que le site garde, pourquoi et combien de temps",
      "Où sont tes données",
      "Cookies et navigateur",
      "Tes droits",
    ]);
    expect(headings(3)).toEqual([
      "Ton compte",
      "Tes connexions",
      "Ton ciel",
      "L'email de confirmation",
      "Le journal de sécurité",
      "Les journaux techniques de la base",
      "Supabase",
      "Vercel",
      "Google (Gmail)",
    ]);
  });

  it("dit combien de temps reste la copie de l'email de confirmation, même sans le compte", () => {
    // Act
    render(<PrivacyPage />);

    // Assert: Gmail keeps every email it sends, and the site has no access to it.
    expect(screen.getByText(/reste dans la boîte d'envoi du site/)).toHaveTextContent(
      `${SENT_EMAILS_KEPT} au plus. Supprimer ton compte ne l'efface pas plus tôt`,
    );
  });

  it("donne la durée de chaque journal, et mène au compte et à la CNIL", () => {
    // Act
    render(<PrivacyPage />);

    // Assert
    expect(screen.getByText(/repérer les abus/)).toHaveTextContent(`Il est gardé ${VERCEL_LOGS_KEPT}.`);
    expect(screen.getByText(/Supabase garde la trace/)).toHaveTextContent(`pendant ${SUPABASE_LOGS_KEPT}.`);
    expect(screen.getByRole("link", { name: "Mon compte" })).toHaveAttribute("href", "/compte");
    expect(screen.getByRole("link", { name: "adresser une plainte" })).toHaveAttribute(
      "href",
      "https://www.cnil.fr/fr/plaintes",
    );
  });
});
