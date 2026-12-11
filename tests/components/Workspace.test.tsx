import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Workspace } from "../../components/Workspace";
import type { ActionResult } from "../../lib/actions/types";
import { computeSky, MAIN_HUB_ID } from "../../lib/constellation/sky";
import type { Hub, Point, Star } from "../../lib/constellation/types";
import type { ConstellationData } from "../../lib/data";
import { resizeObserved } from "../helpers/browser";
import {
  ALICE,
  DOMAIN_CREATIF,
  DOMAIN_SPORT,
  HUB_ALICE,
  STAR_10KM,
  STAR_5KM,
  STAR_NEW,
  STAR_SEMI,
} from "../helpers/sky-fixtures";
import { CREATIF, CROQUIS, DOMAINS, SPORT, STARS, TEN_KM } from "../helpers/sky-model";

/*
 * components/Workspace.tsx: the whole screen (sidebar, sky, panel, forms) with
 * its real children. Only the Server Actions (tested in tests/actions) and the
 * Next.js router are replaced: the tests check that every change shows at once,
 * is sent to the right action when signed in, is undone with a message when
 * saving fails, and never leaves the browser in demo mode.
 *
 * Clicks inside the sky's SVG use fireEvent.click (see Constellation.test.tsx).
 * Reordering domains by drag and drop is left to the end-to-end tests.
 */

const server = vi.hoisted(() => ({
  saveDomain: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  deleteDomain: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  arrangeDomains: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  saveHub: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  placeHubs: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  resetHubPlacement: vi.fn<() => Promise<ActionResult>>(),
  deleteHub: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  saveStar: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  deleteStar: vi.fn<(input: unknown) => Promise<ActionResult>>(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/actions/domains", () => ({
  saveDomain: server.saveDomain,
  deleteDomain: server.deleteDomain,
  arrangeDomains: server.arrangeDomains,
}));
vi.mock("@/lib/actions/hubs", () => ({
  saveHub: server.saveHub,
  placeHubs: server.placeHubs,
  resetHubPlacement: server.resetHubPlacement,
  deleteHub: server.deleteHub,
}));
vi.mock("@/lib/actions/stars", () => ({ saveStar: server.saveStar, deleteStar: server.deleteStar }));
vi.mock("@/lib/actions/auth", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: server.refresh }) }));

const NOW = "2026-12-10T09:00:00.000Z";
const REFUSED: ActionResult = { ok: false, error: "Enregistrement refusé par le serveur." };
const HUB: Hub = { id: HUB_ALICE, name: "Vie pro", position: 0 };

const LIVE: ConstellationData = {
  mode: "live",
  user: ALICE,
  hubs: [],
  hubsEnabled: true,
  positionsEnabled: true,
  mainPosition: null,
  domains: DOMAINS,
  stars: STARS,
  loadError: null,
};
const DEMO: ConstellationData = { ...LIVE, mode: "demo", user: null };
const TWO_CENTRES: Partial<ConstellationData> = {
  hubs: [HUB],
  domains: [SPORT, { ...CREATIF, hubId: HUB_ALICE }],
};

function renderWorkspace(data: Partial<ConstellationData> = {}) {
  const props = { ...LIVE, ...data };
  const { rerender } = render(<Workspace {...props} />);
  act(() => resizeObserved(1000, 800));
  return {
    sky: computeSky(props.hubs, props.domains, props.stars, props.mainPosition),
    update: (next: Partial<ConstellationData>) => rerender(<Workspace {...props} {...next} />),
  };
}

const sky = () => screen.getByRole("group", { name: "Constellations de tes paliers" });
const starButton = (name: string) => within(sky()).getByRole("button", { name });
const panel = (title: string) => screen.getByRole("dialog", { name: `Palier : ${title}` });
const select = (name: string) => fireEvent.click(starButton(name));
const lastSaved = () => server.saveStar.mock.lastCall?.[0] as Star;

describe("Workspace", () => {
  beforeEach(() => {
    for (const action of Object.values(server)) {
      if (action !== server.refresh) vi.mocked(action).mockReset().mockResolvedValue({ ok: true });
    }
    server.refresh.mockReset();
    window.localStorage.setItem("constellation:sidebar-collapsed", "0");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
    vi.spyOn(crypto, "randomUUID").mockReturnValue(STAR_NEW as ReturnType<typeof crypto.randomUUID>);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("écran", () => {
    it("place le ciel dans la zone principale, sous un titre, où mène le lien « Aller au contenu »", () => {
      // Act
      renderWorkspace();

      // Assert
      const main = screen.getByRole("main");
      expect(main).toHaveAttribute("id", "contenu");
      expect(main).toHaveAttribute("tabindex", "-1");
      expect(within(main).getByRole("heading", { level: 1, name: "Ton ciel de paliers" })).toBeInTheDocument();
    });

    it("présente la démonstration avec un lien d'inscription", () => {
      // Act
      renderWorkspace(DEMO);

      // Assert
      expect(screen.getByText("Ciel de démonstration")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Créer mon ciel" })).toHaveAttribute("href", "/register");
      // Underlined at all times: its colour alone does not set it apart (RGAA 10.6).
      expect(screen.getByRole("link", { name: "Créer mon ciel" })).toHaveClass("link");
    });

    it("n'enregistre rien en mode démonstration", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace(DEMO);
      select("10 km, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Valider ce palier" }));

      // Assert
      expect(starButton("10 km, Atteinte")).toBeInTheDocument();
      expect(server.saveStar).not.toHaveBeenCalled();
    });

    it("n'affiche pas le bandeau de démonstration une fois connecté", () => {
      // Act
      renderWorkspace();

      // Assert
      expect(screen.queryByText("Ciel de démonstration")).not.toBeInTheDocument();
    });

    it("guide vers le premier domaine quand le ciel est vide", () => {
      // Act
      renderWorkspace({ domains: [], stars: [] });

      // Assert
      expect(screen.getByRole("heading", { name: "Ton ciel est encore vide" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Nouveau palier" })).toBeDisabled();
    });

    it("guide vers la première étoile quand aucun palier n'existe", () => {
      // Act
      renderWorkspace({ stars: [] });

      // Assert
      expect(screen.getByRole("heading", { name: "Allume ta première étoile" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Nouveau palier" })).toBeEnabled();
    });

    it("affiche la légende des trois statuts", () => {
      // Act
      renderWorkspace();

      // Assert
      const legend = screen.getAllByRole("list").find((list) => list.textContent?.includes("Verrouillée"));
      expect(legend).toHaveTextContent("AtteinteAccessibleVerrouillée");
    });

    it("annonce l'erreur de chargement et la laisse fermer", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace({ loadError: "Impossible de charger ton ciel." });

      // Act
      expect(screen.getByRole("alert")).toHaveTextContent("Impossible de charger ton ciel.");
      await user.click(screen.getByRole("button", { name: "Fermer le message" }));

      // Assert
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("affiche les données fraîches envoyées par le serveur", () => {
      // Arrange
      const { update } = renderWorkspace();

      // Act
      update({ stars: STARS.map((star) => (star.id === STAR_10KM ? { ...star, achievedAt: NOW } : star)) });

      // Assert
      expect(starButton("10 km, Atteinte")).toBeInTheDocument();
      expect(starButton("Semi-marathon, Accessible")).toBeInTheDocument();
    });
  });

  describe("paliers", () => {
    it("crée un palier, l'enregistre, le dessine et ouvre sa fenêtre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Nouveau palier" }));
      await user.type(screen.getByRole("textbox", { name: "Titre" }), "Nager 1 km");
      await user.click(screen.getByRole("button", { name: "Créer le palier" }));

      // Assert
      expect(screen.queryByRole("dialog", { name: "Nouveau palier" })).not.toBeInTheDocument();
      expect(starButton("Nager 1 km, Accessible")).toBeInTheDocument();
      expect(panel("Nager 1 km")).toBeInTheDocument();
      expect(lastSaved()).toMatchObject({ id: STAR_NEW, title: "Nager 1 km", domainId: DOMAIN_SPORT });
    });

    it("valide à la création un palier dont l'objectif chiffré est déjà atteint", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      await user.click(screen.getByRole("button", { name: "Nouveau palier" }));
      await user.type(screen.getByRole("textbox", { name: "Titre" }), "Lire 10 livres");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "10");
      await user.type(screen.getByRole("textbox", { name: "Actuel" }), "10");

      // Act
      await user.click(screen.getByRole("button", { name: "Créer le palier" }));

      // Assert
      expect(lastSaved()).toMatchObject({ currentValue: 10, targetValue: 10, achievedAt: NOW });
      expect(starButton("Lire 10 livres, Atteinte")).toBeInTheDocument();
    });

    it("ne valide pas un objectif atteint tant que les prérequis ne le sont pas", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("Semi-marathon, Verrouillée");
      await user.click(screen.getByRole("button", { name: "Palier suivant" }));
      await user.type(screen.getByRole("textbox", { name: "Titre" }), "Marathon");
      await user.click(screen.getByRole("checkbox", { name: "Objectif chiffré avec barre de progression" }));
      await user.type(screen.getByRole("textbox", { name: "Objectif" }), "42");
      await user.type(screen.getByRole("textbox", { name: "Actuel" }), "42");

      // Act
      await user.click(screen.getByRole("button", { name: "Créer le palier" }));

      // Assert
      expect(lastSaved()).toMatchObject({ achievedAt: null, prerequisiteIds: [STAR_SEMI] });
      expect(starButton("Marathon, Verrouillée")).toBeInTheDocument();
    });

    it("valide un palier accessible et débloque ceux qui en dépendent", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("10 km, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Valider ce palier" }));

      // Assert
      expect(lastSaved()).toMatchObject({ id: STAR_10KM, achievedAt: NOW });
      expect(starButton("10 km, Atteinte")).toBeInTheDocument();
      expect(starButton("Semi-marathon, Accessible")).toBeInTheDocument();
      // What the colours show is also read aloud.
      expect(screen.getByRole("status")).toHaveTextContent("« 10 km » atteint. 1 palier débloqué : Semi-marathon.");
    });

    it("annule la validation d'un palier atteint", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("5 km, Atteinte");

      // Act
      await user.click(screen.getByRole("button", { name: "Annuler la validation" }));

      // Assert
      expect(lastSaved()).toMatchObject({ id: STAR_5KM, achievedAt: null });
      expect(starButton("10 km, Verrouillée")).toBeInTheDocument();
    });

    it("met à jour la progression et valide le palier une fois l'objectif atteint", async () => {
      // Arrange
      const user = userEvent.setup();
      const goal = { ...TEN_KM, targetValue: 10, currentValue: 4, unit: "km" };
      renderWorkspace({ stars: STARS.map((star) => (star.id === STAR_10KM ? goal : star)) });
      select("10 km, Accessible");
      const field = screen.getByRole("textbox", { name: "Valeur actuelle" });

      // Act
      await user.clear(field);
      await user.type(field, "10{Enter}");

      // Assert
      expect(lastSaved()).toMatchObject({ id: STAR_10KM, currentValue: 10, achievedAt: NOW });
      expect(screen.getByText("10 / 10 km")).toBeInTheDocument();
    });

    it("modifie un palier depuis sa fenêtre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("10 km, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier" }));
      const title = screen.getByRole("textbox", { name: "Titre" });
      await user.clear(title);
      await user.type(title, "10 km en 50 min");
      await user.click(screen.getByRole("button", { name: "Enregistrer" }));

      // Assert
      expect(lastSaved()).toMatchObject({ id: STAR_10KM, title: "10 km en 50 min" });
      expect(panel("10 km en 50 min")).toBeInTheDocument();
    });

    it("prépare le palier suivant avec le palier choisi en prérequis", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("Premier croquis, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Palier suivant" }));

      // Assert
      expect(screen.getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_CREATIF);
      expect(screen.getByLabelText("Premier croquis")).toBeChecked();
    });

    it("supprime un palier et le retire des prérequis des autres", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("10 km, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Supprimer ce palier" }));
      await user.click(screen.getByRole("button", { name: "Supprimer ?" }));

      // Assert
      expect(screen.getByRole("status")).toHaveTextContent("« 10 km » supprimé.");
      expect(server.deleteStar).toHaveBeenCalledWith(STAR_10KM);
      expect(within(sky()).queryByRole("button", { name: /^10 km/ })).not.toBeInTheDocument();
      expect(starButton("Semi-marathon, Accessible")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("ouvre la création dans le domaine double-cliqué du ciel", () => {
      // Arrange
      const { sky: geometry } = renderWorkspace();
      const croquis = geometry.places.get(CROQUIS.id) as Point;
      const transform = sky().querySelector(":scope > g")?.getAttribute("transform") ?? "";
      const [, x, y, k] = /translate\(([^,]+),([^)]+)\) scale\(([^)]+)\)/.exec(transform)?.map(Number) ?? [];

      // Act
      fireEvent.doubleClick(sky(), { clientX: x + croquis.x * k, clientY: y + croquis.y * k });

      // Assert
      expect(screen.getByRole("dialog", { name: "Nouveau palier" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_CREATIF);
    });

    it("ferme la fenêtre du palier avec Échap et le formulaire sans rien créer", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      select("10 km, Accessible");

      // Act
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: "Nouveau palier" }));
      await user.click(screen.getByRole("button", { name: "Annuler" }));

      // Assert
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(server.saveStar).not.toHaveBeenCalled();
    });
  });

  describe("vue en liste", () => {
    const list = () => screen.getByRole("region", { name: "Liste des paliers" });

    it("remplace le dessin par la liste des paliers et retient ce choix", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Liste" }));

      // Assert
      expect(screen.getByRole("button", { name: "Liste" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Ciel" })).toHaveAttribute("aria-pressed", "false");
      expect(screen.queryByRole("group", { name: "Constellations de tes paliers" })).not.toBeInTheDocument();
      expect(within(list()).getByRole("button", { name: "10 km, Accessible" })).toBeInTheDocument();
      expect(window.localStorage.getItem("constellation:view")).toBe("list");
    });

    it("s'ouvre directement sur la liste choisie lors d'une visite précédente", () => {
      // Arrange
      window.localStorage.setItem("constellation:view", "list");

      // Act
      renderWorkspace();

      // Assert
      expect(list()).toBeInTheDocument();
    });

    it("revient au dessin du ciel", async () => {
      // Arrange
      window.localStorage.setItem("constellation:view", "list");
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Ciel" }));

      // Assert
      expect(sky()).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Liste des paliers" })).not.toBeInTheDocument();
    });

    it("s'atteint par le lien d'évitement, qui place le focus sur son titre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.tab();
      await user.keyboard("{Enter}");

      // Assert
      expect(screen.getByRole("link", { name: "Aller à la liste des paliers" })).toHaveAttribute(
        "href",
        "#liste-paliers-titre",
      );
      expect(screen.getByRole("heading", { level: 2, name: "Liste des paliers" })).toHaveFocus();
    });

    it("valide un palier depuis sa fenêtre, ouverte sous lui dans la liste", async () => {
      // Arrange
      window.localStorage.setItem("constellation:view", "list");
      const user = userEvent.setup();
      renderWorkspace();
      await user.click(screen.getByRole("button", { name: "10 km, Accessible" }));

      // Act
      await user.click(
        within(screen.getByRole("region", { name: "Palier : 10 km" })).getByRole("button", { name: "Valider ce palier" }),
      );

      // Assert
      expect(lastSaved()).toMatchObject({ id: STAR_10KM, achievedAt: NOW });
      expect(within(list()).getByRole("button", { name: "10 km, Atteinte" })).toHaveAttribute("aria-expanded", "true");
      expect(within(list()).getByRole("button", { name: "Semi-marathon, Accessible" })).toBeInTheDocument();
    });

    it("ajoute un palier dans un domaine de la liste", async () => {
      // Arrange
      window.localStorage.setItem("constellation:view", "list");
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un palier à Créatif" }));

      // Assert
      const form = screen.getByRole("dialog", { name: "Nouveau palier" });
      expect(within(form).getByRole("combobox", { name: "Domaine" })).toHaveValue(DOMAIN_CREATIF);
    });
  });

  describe("échec de l'enregistrement", () => {
    it("annule la modification à l'écran, affiche l'erreur et recharge les données", async () => {
      // Arrange
      const user = userEvent.setup();
      server.saveStar.mockResolvedValue(REFUSED);
      renderWorkspace();
      select("10 km, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Valider ce palier" }));

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent("Enregistrement refusé par le serveur.");
      expect(starButton("10 km, Accessible")).toBeInTheDocument();
      expect(server.refresh).toHaveBeenCalledOnce();
    });

    it("prévient quand la connexion est perdue", async () => {
      // Arrange
      const user = userEvent.setup();
      server.deleteStar.mockRejectedValue(new TypeError("Failed to fetch"));
      renderWorkspace();
      select("Premier croquis, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Supprimer ce palier" }));
      await user.click(screen.getByRole("button", { name: "Supprimer ?" }));

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Connexion perdue : la modification n'a pas été enregistrée.",
      );
      expect(starButton("Premier croquis, Accessible")).toBeInTheDocument();
    });

    it("remet un domaine supprimé et ses paliers quand le serveur refuse", async () => {
      // Arrange
      const user = userEvent.setup();
      server.deleteDomain.mockResolvedValue(REFUSED);
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le domaine" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent("Enregistrement refusé par le serveur.");
      expect(screen.getByRole("button", { name: "Modifier Créatif" })).toBeInTheDocument();
      expect(starButton("Premier croquis, Accessible")).toBeInTheDocument();
    });
  });

  describe("domaines", () => {
    it("change l'ordre des domaines au clavier : le ciel suit, l'ordre est enregistré, le focus reste", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();
      await user.click(screen.getByRole("button", { name: "Modifier Sport" }));

      // Act
      await user.click(screen.getByRole("button", { name: "Descendre le domaine" }));

      // Assert
      expect(server.arrangeDomains).toHaveBeenCalledWith([
        { id: DOMAIN_CREATIF, hubId: null, position: 0 },
        { id: DOMAIN_SPORT, hubId: null, position: 1 },
      ]);
      const navigation = screen.getByRole("navigation", { name: "Domaines" });
      expect(within(navigation).getByRole("button", { name: "Modifier Créatif" })).toBeInTheDocument();
      // Sport is now last: the focus moves to the button that still works.
      expect(screen.getByRole("button", { name: "Descendre le domaine" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Monter le domaine" })).toHaveFocus();
    });

    it("ajoute un domaine et l'enregistre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un domaine" }));
      await user.keyboard("Lecture{Enter}");

      // Assert
      expect(server.saveDomain).toHaveBeenCalledWith(
        expect.objectContaining({ id: STAR_NEW, name: "Lecture", position: 2, hubId: null }),
      );
      expect(screen.getByRole("button", { name: "Modifier Lecture" })).toBeInTheDocument();
    });

    it("renomme un domaine sans toucher à ses paliers", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Sport" }));
      await user.keyboard(" et santé{Enter}");

      // Assert
      expect(server.saveDomain).toHaveBeenCalledWith({ ...SPORT, name: "Sport et santé", hubId: null });
      expect(screen.getByRole("button", { name: "Modifier Sport et santé" })).toBeInTheDocument();
      expect(starButton("10 km, Accessible")).toBeInTheDocument();
    });

    it("n'envoie pas de centre tant que la migration des centres manque", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace({ hubsEnabled: false });

      // Act
      await user.click(screen.getByRole("button", { name: "Ajouter un domaine" }));
      await user.keyboard("Lecture{Enter}");

      // Assert
      const payload = server.saveDomain.mock.lastCall?.[0] as Record<string, unknown>;
      expect(payload.name).toBe("Lecture");
      expect(payload.hubId).toBeUndefined();
    });

    it("supprime un domaine avec ses paliers et le retire comme second domaine", async () => {
      // Arrange
      const user = userEvent.setup();
      const bridge = { ...TEN_KM, secondaryDomainId: DOMAIN_CREATIF };
      renderWorkspace({ stars: STARS.map((star) => (star.id === STAR_10KM ? bridge : star)) });
      select("Premier croquis, Accessible");

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier Créatif" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le domaine" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(server.deleteDomain).toHaveBeenCalledWith(DOMAIN_CREATIF);
      expect(within(sky()).queryByRole("button", { name: /^Premier croquis/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      select("10 km, Accessible");
      expect(within(panel("10 km")).queryByText("Créatif")).not.toBeInTheDocument();
    });
  });

  describe("centres", () => {
    it("crée un centre et l'enregistre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace();

      // Act
      await user.click(screen.getByRole("button", { name: "Nouveau centre" }));
      await user.keyboard("Vie pro{Enter}");

      // Assert
      expect(server.saveHub).toHaveBeenCalledWith({ id: STAR_NEW, name: "Vie pro", position: 0 });
      expect(screen.getByRole("navigation", { name: "Centres et domaines" })).toBeInTheDocument();
    });

    it("renomme un centre", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace(TWO_CENTRES);

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier le centre Vie pro" }));
      await user.keyboard(" et études{Enter}");

      // Assert
      expect(server.saveHub).toHaveBeenCalledWith({ ...HUB, name: "Vie pro et études" });
      expect(
        screen.getByRole("button", { name: "Centre Vie pro et études : Entrée pour zoomer, flèches ou glisser pour déplacer" }),
      ).toBeInTheDocument();
    });

    it("supprime un centre : ses domaines reviennent au centre principal", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace(TWO_CENTRES);

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier le centre Vie pro" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le centre" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(server.deleteHub).toHaveBeenCalledWith(HUB_ALICE);
      expect(screen.getByRole("navigation", { name: "Domaines" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Modifier Créatif" })).toBeInTheDocument();
    });

    it("remet le centre et ses domaines quand la suppression échoue", async () => {
      // Arrange
      const user = userEvent.setup();
      server.deleteHub.mockResolvedValue(REFUSED);
      renderWorkspace(TWO_CENTRES);

      // Act
      await user.click(screen.getByRole("button", { name: "Modifier le centre Vie pro" }));
      await user.click(screen.getByRole("button", { name: "Supprimer le centre" }));
      await user.click(screen.getByRole("button", { name: "Supprimer" }));

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent("Enregistrement refusé par le serveur.");
      expect(screen.getByRole("listitem", { name: "Centre Vie pro" })).toHaveTextContent("Vie pro0/1");
    });

    it("zoome sur le centre choisi dans la barre latérale", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace(TWO_CENTRES);
      const before = sky().querySelector(":scope > g")?.getAttribute("transform");

      // Act
      await user.click(screen.getByRole("button", { name: "Vie pro" }));

      // Assert
      await waitFor(
        () => expect(sky().querySelector(":scope > g")?.getAttribute("transform")).not.toBe(before),
        { timeout: 3000 },
      );
    });

    it("enregistre la place des centres après un glissement dans le ciel", () => {
      // Arrange
      renderWorkspace(TWO_CENTRES);
      const handle = screen.getByRole("button", { name: /^Centre Vie pro :/ });

      // Act
      fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 300, clientY: 300 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 380, clientY: 300 });
      fireEvent.pointerUp(handle, { pointerId: 1 });

      // Assert
      const placements = server.placeHubs.mock.lastCall?.[0] as { hubId: string }[];
      expect(placements.map((placement) => placement.hubId)).toEqual([MAIN_HUB_ID, HUB_ALICE]);
      expect(screen.getByRole("button", { name: "Ranger automatiquement les centres" })).toBeInTheDocument();
    });

    it("remet les centres à leur place quand le déplacement n'est pas enregistré", async () => {
      // Arrange
      server.placeHubs.mockResolvedValue(REFUSED);
      renderWorkspace(TWO_CENTRES);
      const handle = screen.getByRole("button", { name: /^Centre Vie pro :/ });

      // Act
      fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 300, clientY: 300 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 380, clientY: 300 });
      fireEvent.pointerUp(handle, { pointerId: 1 });

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent("Enregistrement refusé par le serveur.");
      expect(screen.queryByRole("button", { name: "Ranger automatiquement les centres" })).not.toBeInTheDocument();
    });

    it("range automatiquement les centres placés à la main", async () => {
      // Arrange
      const user = userEvent.setup();
      renderWorkspace({ ...TWO_CENTRES, hubs: [{ ...HUB, x: 900, y: 0 }], mainPosition: { x: 0, y: 0 } });

      // Act
      await user.click(screen.getByRole("button", { name: "Ranger automatiquement les centres" }));

      // Assert
      expect(server.resetHubPlacement).toHaveBeenCalledOnce();
      expect(screen.queryByRole("button", { name: "Ranger automatiquement les centres" })).not.toBeInTheDocument();
    });

    it("garde les centres placés à la main quand le rangement échoue", async () => {
      // Arrange
      const user = userEvent.setup();
      server.resetHubPlacement.mockResolvedValue(REFUSED);
      renderWorkspace({ ...TWO_CENTRES, hubs: [{ ...HUB, x: 900, y: 0 }], mainPosition: { x: 0, y: 0 } });

      // Act
      await user.click(screen.getByRole("button", { name: "Ranger automatiquement les centres" }));

      // Assert
      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Ranger automatiquement les centres" })).toBeInTheDocument();
    });
  });
});
