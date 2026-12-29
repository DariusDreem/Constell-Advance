import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "../../components/sidebar/Sidebar";
import { DOMAIN_COLORS } from "../../lib/constellation/palette";
import type { DomainPlacement } from "../../lib/constellation/arrange";
import type { AccountUser, Domain, Hub } from "../../lib/constellation/types";
import { ALICE, DOMAIN_CREATIF, DOMAIN_SPORT, HUB_ALICE, UNKNOWN_ID } from "../helpers/sky-fixtures";
import { CREATIF, DOMAINS, SPORT, STARS } from "../helpers/sky-model";

/*
 * components/sidebar/Sidebar.tsx with its parts (DomainEditor, HubEditor,
 * CollapseToggle, AccountSection, useSidebarCollapsed). Every change is
 * reported to the workspace through a callback. Reordering domains by drag and
 * drop relies on layout measurements jsdom does not make: it is left to the
 * end-to-end tests and the acceptance checklist.
 */

const auth = vi.hoisted(() => ({ signOut: vi.fn(async () => {}) }));
vi.mock("@/lib/actions/auth", () => auth);

const STORAGE_KEY = "constellation:sidebar-collapsed";
const HUB: Hub = { id: HUB_ALICE, name: "Vie pro", position: 0 };

type Props = Parameters<typeof Sidebar>[0];

function renderSidebar(props: Partial<Props> = {}) {
  const handlers = {
    onFocusDomain: vi.fn<(id: string | null) => void>(),
    onSaveDomain: vi.fn<(domain: Domain) => void>(),
    onDeleteDomain: vi.fn<(id: string) => void>(),
    onArrange: vi.fn<(placements: DomainPlacement[]) => void>(),
    onArrangeCommit: vi.fn<(placements: DomainPlacement[]) => void>(),
    onSaveHub: vi.fn<(hub: Hub) => void>(),
    onDeleteHub: vi.fn<(id: string) => void>(),
    onZoomHub: vi.fn<(hubId: string) => void>(),
    onResetPlacement: vi.fn<() => void>(),
  };
  render(
    <Sidebar
      hubs={[]}
      hubsEnabled
      domains={DOMAINS}
      stars={STARS}
      user={null}
      focusDomainId={null}
      canResetPlacement={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

/** The sky with a second centre holding the "Créatif" domain. */
const withHub = (extra: Partial<Props> = {}): Partial<Props> => ({
  hubs: [HUB],
  domains: [SPORT, { ...CREATIF, hubId: HUB_ALICE }],
  ...extra,
});

const NEW_ID = UNKNOWN_ID;

describe("Sidebar", () => {
  beforeEach(() => {
    // Starts expanded, whatever an earlier test left in memory.
    window.localStorage.setItem(STORAGE_KEY, "0");
    vi.spyOn(crypto, "randomUUID").mockReturnValue(NEW_ID as ReturnType<typeof crypto.randomUUID>);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("liste des domaines (un seul centre)", () => {
    it("liste les domaines dans l'ordre avec leurs paliers atteints sur le total", () => {
      // Act
      renderSidebar({ domains: [CREATIF, SPORT] });

      // Assert
      const nav = screen.getByRole("navigation", { name: "Domaines" });
      const rows = within(nav).getAllByRole("listitem");
      expect(rows.map((row) => row.textContent)).toEqual(["Sport1/3", "Créatif0/1"]);
    });

    it("invite à créer le premier domaine quand il n'y en a aucun", () => {
      // Act
      renderSidebar({ domains: [], stars: [] });

      // Assert
      expect(
        screen.getByText("Aucun domaine pour l'instant. Ajoute le premier avec le bouton +."),
      ).toBeInTheDocument();
    });

    it("crée un domaine avec la couleur suivante de la palette, en dernière position", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveDomain } = renderSidebar();

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un domaine" }));
      await user.keyboard("Lecture{Enter}");

      // Assert
      expect(onSaveDomain).toHaveBeenCalledWith({
        id: NEW_ID,
        position: 2,
        name: "Lecture",
        color: DOMAIN_COLORS[2],
        hubId: null,
      });
      expect(screen.queryByRole("textbox", { name: "Nom du domaine" })).not.toBeInTheDocument();
    });

    it("renomme un domaine depuis son bouton Modifier", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveDomain } = renderSidebar();

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Sport" }));
      const field = screen.getByRole("textbox", { name: "Nom du domaine" });
      await user.clear(field);
      await user.type(field, "Course à pied{Enter}");

      // Assert
      expect(onSaveDomain).toHaveBeenCalledWith({ ...SPORT, name: "Course à pied", hubId: null });
    });

    it("supprime un domaine après confirmation", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onDeleteDomain } = renderSidebar();

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le domaine" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(onDeleteDomain).toHaveBeenCalledWith(DOMAIN_CREATIF);
      expect(screen.getByRole("button", { name: "Modifier Créatif" })).toBeInTheDocument();
    });

    it("atteint au clavier le bouton Modifier de chaque domaine", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSidebar();
      const edits = [
        screen.getByRole("button", { name: "Modifier Sport" }),
        screen.getByRole("button", { name: "Modifier Créatif" }),
      ];

      // Act: Tab until the focus reaches them, as a keyboard user would.
      const reached: HTMLElement[] = [];
      for (let step = 0; step < 15 && reached.length < edits.length; step++) {
        await user.tab();
        if (edits.includes(document.activeElement as HTMLElement)) reached.push(document.activeElement as HTMLElement);
      }

      // Assert: shown on hover or focus, never removed from the page.
      expect(reached).toEqual(edits);
      for (const button of edits) {
        expect(button).toHaveClass("reveal-on-hover");
        expect(button).not.toHaveClass("hidden");
      }
    });

    it("change l'ordre d'un domaine sans le faire glisser", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onArrange, onArrangeCommit } = renderSidebar();
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));

      // Act
      await user.click(screen.getByRole("button", { name: "Monter le domaine" }));

      // Assert: shown in the sky and saved at once.
      const placements = [
        { id: DOMAIN_CREATIF, hubId: null, position: 0 },
        { id: DOMAIN_SPORT, hubId: null, position: 1 },
      ];
      expect(onArrange).toHaveBeenCalledWith(placements);
      expect(onArrangeCommit).toHaveBeenCalledWith(placements);
      expect(screen.getByRole("button", { name: "Descendre le domaine" })).toBeDisabled();
    });

    it("garde chaque domaine dans son centre : il en change par le choix du centre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));

      // Assert: alone in « Vie pro », it can move neither up nor down.
      expect(screen.getByRole("button", { name: "Monter le domaine" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Descendre le domaine" })).toBeDisabled();
      expect(screen.getByRole("combobox", { name: "Centre" })).toBeInTheDocument();
    });

    it("referme l'éditeur avec Échap sans rien enregistrer", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveDomain } = renderSidebar();
      await user.click(screen.getByRole("button", { name: "Modifier Sport" }));

      // Act
      await user.keyboard("{Escape}");

      // Assert
      expect(screen.queryByRole("textbox", { name: "Nom du domaine" })).not.toBeInTheDocument();
      expect(onSaveDomain).not.toHaveBeenCalled();
    });

    it("met en avant dans le ciel le domaine survolé", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onFocusDomain } = renderSidebar();

      // Act
      await user.hover(screen.getByText("Sport"));
      await user.unhover(screen.getByText("Sport"));

      // Assert
      expect(onFocusDomain.mock.calls).toEqual([[DOMAIN_SPORT], [null]]);
    });

    it("crée un nouveau centre", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveHub } = renderSidebar();

      // Act
      await user.click(screen.getByRole("button", { name: "Nouveau centre" }));
      await user.keyboard("Vie pro{Enter}");

      // Assert
      expect(onSaveHub).toHaveBeenCalledWith({ id: NEW_ID, name: "Vie pro", position: 0 });
    });

    it("explique comment activer les centres tant que la migration manque", () => {
      // Act
      renderSidebar({ hubsEnabled: false });

      // Assert
      expect(screen.queryByRole("button", { name: "Nouveau centre" })).not.toBeInTheDocument();
      expect(screen.getByText("0002_hubs.sql")).toBeInTheDocument();
    });
  });

  describe("centres", () => {
    it("regroupe les domaines sous leur centre avec le total de chaque centre", () => {
      // Act
      renderSidebar(withHub());

      // Assert
      const nav = screen.getByRole("navigation", { name: "Centres et domaines" });
      const main = within(nav).getByRole("listitem", { name: "Centre Principal" });
      const pro = within(nav).getByRole("listitem", { name: "Centre Vie pro" });
      expect(main).toHaveTextContent("Principal1/3");
      expect(pro).toHaveTextContent("Vie pro0/1");
    });

    it("rattache au centre principal un domaine dont le centre n'existe plus", () => {
      // Act
      renderSidebar({ hubs: [HUB], domains: [SPORT, { ...CREATIF, hubId: UNKNOWN_ID }] });

      // Assert
      expect(screen.getByRole("listitem", { name: "Centre Principal" })).toHaveTextContent("1/4");
      expect(screen.getByText("Glisse un domaine ici, ou ajoutes-en un")).toBeInTheDocument();
    });

    it("zoome sur un centre quand on clique sur son nom", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onZoomHub } = renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Vie pro" }));

      // Assert
      expect(onZoomHub).toHaveBeenCalledWith(HUB_ALICE);
    });

    it("ajoute un domaine directement dans un centre", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveDomain } = renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un domaine à Vie pro" }));

      // Assert
      expect(screen.getByRole("combobox", { name: "Centre" })).toHaveValue(HUB_ALICE);

      // Act
      await user.keyboard("Dessin{Enter}");

      // Assert
      expect(onSaveDomain).toHaveBeenCalledWith(expect.objectContaining({ name: "Dessin", hubId: HUB_ALICE }));
    });

    it("propose d'ajouter un domaine dans un centre vide", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSidebar({ hubs: [HUB] });

      // Act
      await user.click(screen.getByRole("button", { name: "Glisse un domaine ici, ou ajoutes-en un" }));

      // Assert
      expect(screen.getByRole("combobox", { name: "Centre" })).toHaveValue(HUB_ALICE);
    });

    it("déplace un domaine vers le centre principal depuis son éditeur", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveDomain } = renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));
      await user.selectOptions(screen.getByRole("combobox", { name: "Centre" }), "Principal");
      await user.click(screen.getByRole("button", { name: "OK" }));

      // Assert
      expect(onSaveDomain).toHaveBeenCalledWith({ ...CREATIF, hubId: null });
    });

    it("renomme puis supprime un centre", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveHub, onDeleteHub } = renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier le centre Vie pro" }));
      await user.keyboard(" et études{Enter}");

      // Assert
      expect(onSaveHub).toHaveBeenCalledWith({ ...HUB, name: "Vie pro et études" });

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier le centre Vie pro" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le centre" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(onDeleteHub).toHaveBeenCalledWith(HUB_ALICE);
    });

    it("ne propose de ranger les centres qu'après un déplacement à la main", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onResetPlacement } = renderSidebar(withHub({ canResetPlacement: true }));

      // Act
      await user.click(screen.getByRole("button", { name: "Ranger automatiquement les centres" }));

      // Assert
      expect(onResetPlacement).toHaveBeenCalledOnce();
    });

    it("cache le bouton de rangement tant qu'aucun centre n'a été déplacé", () => {
      // Act
      renderSidebar(withHub());

      // Assert
      expect(screen.queryByRole("button", { name: "Ranger automatiquement les centres" })).not.toBeInTheDocument();
    });

    it("ajoute un centre à la suite des autres", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSaveHub } = renderSidebar(withHub());

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un centre" }));
      await user.keyboard("Famille{Enter}");

      // Assert
      expect(onSaveHub).toHaveBeenCalledWith({ id: NEW_ID, name: "Famille", position: 1 });
    });
  });

  describe("panneau replié", () => {
    it("se replie, s'en souvient et se déploie de nouveau", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSidebar();
      const toggle = screen.getByRole("button", { name: "Réduire le panneau" });
      expect(toggle).toHaveAttribute("aria-expanded", "true");

      // Act
      await user.click(toggle);

      // Assert
      expect(screen.getByRole("button", { name: "Déployer le panneau" })).toHaveAttribute("aria-expanded", "false");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe("1");
      expect(screen.getByRole("button", { name: "Sport" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Modifier Sport" })).not.toBeInTheDocument();

      // Act
      await user.click(screen.getByRole("button", { name: "Déployer le panneau" }));

      // Assert
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe("0");
      expect(screen.getByRole("button", { name: "Modifier Sport" })).toBeInTheDocument();
    });

    it("s'ouvre replié quand il l'était à la visite précédente", () => {
      // Arrange
      window.localStorage.setItem(STORAGE_KEY, "1");

      // Act
      renderSidebar();

      // Assert
      expect(screen.getByRole("button", { name: "Déployer le panneau" })).toBeInTheDocument();
    });

    it("garde l'état en mémoire quand le navigateur bloque le stockage local", async () => {
      // Arrange
      const user = userEvent.setup();
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("SecurityError");
      });
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("SecurityError");
      });
      renderSidebar();

      // Act & Assert
      await user.click(screen.getByRole("button", { name: "Réduire le panneau" }));
      expect(screen.getByRole("button", { name: "Déployer le panneau" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Déployer le panneau" }));
      expect(screen.getByRole("button", { name: "Réduire le panneau" })).toBeInTheDocument();
    });

    it("zoome sur le centre d'un domaine et le met en avant au clavier", async () => {
      // Arrange
      window.localStorage.setItem(STORAGE_KEY, "1");
      const user = userEvent.setup();
      const { onZoomHub, onFocusDomain } = renderSidebar(withHub());

      // Act
      screen.getByRole("button", { name: "Créatif" }).focus();
      await user.keyboard("{Enter}");
      await user.tab();

      // Assert
      expect(onZoomHub).toHaveBeenCalledWith(HUB_ALICE);
      expect(onFocusDomain).toHaveBeenCalledWith(DOMAIN_CREATIF);
      expect(onFocusDomain).toHaveBeenLastCalledWith(null);
    });

    it("ne zoome pas quand il n'y a qu'un seul centre", async () => {
      // Arrange
      window.localStorage.setItem(STORAGE_KEY, "1");
      const user = userEvent.setup();
      const { onZoomHub } = renderSidebar();

      // Act
      await user.click(screen.getByRole("button", { name: "Sport" }));

      // Assert
      expect(onZoomHub).not.toHaveBeenCalled();
    });
  });

  describe("compte", () => {
    const ACCOUNT: AccountUser = ALICE;

    it("propose la connexion et l'inscription aux visiteurs", () => {
      // Act
      renderSidebar();

      // Assert
      expect(screen.getByRole("link", { name: "Connexion" })).toHaveAttribute("href", "/login");
      expect(screen.getByRole("link", { name: "Inscription" })).toHaveAttribute("href", "/register");
    });

    it("garde un lien de connexion quand le panneau est replié", () => {
      // Arrange
      window.localStorage.setItem(STORAGE_KEY, "1");

      // Act
      renderSidebar();

      // Assert
      expect(screen.getByRole("link", { name: "Connexion" })).toHaveAttribute("href", "/login");
      expect(screen.queryByRole("link", { name: "Inscription" })).not.toBeInTheDocument();
    });

    it("affiche le compte connecté et le déconnecte", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSidebar({ user: ACCOUNT });

      // Act
      await user.click(screen.getByRole("button", { name: "Déconnexion" }));

      // Assert
      expect(screen.getByText("alice@exemple.fr")).toBeInTheDocument();
      expect(screen.getByTitle("alice@exemple.fr")).toHaveTextContent("A");
      expect(auth.signOut).toHaveBeenCalledOnce();
    });

    it("mène l'utilisateur connecté à la page de son compte", () => {
      // Act
      renderSidebar({ user: ACCOUNT });

      // Assert: the name holds the visible text (WCAG 2.5.3).
      expect(screen.getByRole("link", { name: "Mon compte alice@exemple.fr" })).toHaveAttribute("href", "/compte");
    });

    it.each([
      ["un visiteur", null],
      ["l'utilisateur connecté", ACCOUNT],
    ])("mène %s à la page de confidentialité", (_label, user) => {
      // Act
      renderSidebar({ user });

      // Assert
      expect(screen.getByRole("link", { name: "Confidentialité" })).toHaveAttribute("href", "/confidentialite");
    });

    it("garde l'initiale et la déconnexion quand le panneau est replié", () => {
      // Arrange
      window.localStorage.setItem(STORAGE_KEY, "1");

      // Act
      renderSidebar({ user: ACCOUNT });

      // Assert
      expect(screen.getByTitle("alice@exemple.fr")).toHaveTextContent("A");
      expect(screen.queryByText("alice@exemple.fr")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Déconnexion" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Mon compte : alice@exemple.fr" })).toHaveAttribute("href", "/compte");
    });
  });
});
