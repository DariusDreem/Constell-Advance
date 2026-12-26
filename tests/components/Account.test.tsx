import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountPanel } from "../../components/account/AccountPanel";
import { NOT_CONFIGURED, type DeleteAccountState } from "../../lib/actions/types";
import type { SkyView } from "../../lib/api/sky";
import { ALICE } from "../helpers/sky-fixtures";

/*
 * components/account/*: the page « Mon compte », with the export and the
 * deletion. The Server Action and the API are replaced: they have their own
 * tests; here we check what the user sees, sends and saves.
 */

const actions = vi.hoisted(() => ({
  deleteAccount: vi.fn<(previous: DeleteAccountState, formData: FormData) => Promise<DeleteAccountState>>(),
}));
vi.mock("@/lib/actions/account", () => actions);

const SKY: SkyView = {
  user: ALICE,
  features: { hubs: true, positions: true },
  mainPosition: null,
  hubs: [],
  domains: [{ id: "d1", name: "Sport", color: "#fb7185", position: 0, hubId: null }],
  stars: [],
};

const answer = (body: unknown, status = 200) => Response.json(body, { status });
const request = vi.fn<typeof fetch>();
/** The files the page handed to the browser: their name and content. */
let saved: { name: string; blob: Blob }[];

beforeEach(() => {
  actions.deleteAccount.mockReset().mockResolvedValue({ error: null });
  request.mockReset().mockResolvedValue(answer(SKY));
  vi.stubGlobal("fetch", request);
  saved = [];
  // jsdom has no object URLs and does not download: keep what the link carried.
  let blob = new Blob();
  URL.createObjectURL = vi.fn((content: Blob) => {
    blob = content;
    return "blob:export";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const exportButton = () => screen.getByRole("button", { name: "Exporter mes données" });
const openButton = () => screen.getByRole("button", { name: "Supprimer mon compte" });
const confirmButton = () => screen.getByRole("button", { name: "Supprimer définitivement" });

describe("page « Mon compte »", () => {
  it("affiche l'email du compte, dans la zone principale, et mène à la confidentialité", () => {
    // Act
    render(<AccountPanel user={ALICE} />);

    // Assert
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    expect(screen.getByRole("heading", { level: 1, name: "Mon compte" })).toBeInTheDocument();
    expect(screen.getByText(ALICE.email)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Confidentialité" })).toHaveAttribute("href", "/confidentialite");
    expect(screen.getByRole("link", { name: "Retour au ciel" })).toHaveAttribute("href", "/");
  });

  it("explique que les comptes ne sont pas activés et bloque les deux actions", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={null} />);

    // Act
    await user.click(openButton());

    // Assert
    expect(screen.getByText(NOT_CONFIGURED)).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
    expect(confirmButton()).toBeDisabled();
  });
});

describe("Exporter mes données", () => {
  it("enregistre la réponse de GET /api/v1/sky dans un fichier JSON et l'annonce", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={ALICE} />);

    // Act
    await user.click(exportButton());

    // Assert
    const status = await screen.findByRole("status");
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/v1/sky", { cache: "no-store" });
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toMatch(/^constellation-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(await saved[0].blob.text())).toEqual(SKY);
    expect(status).toHaveTextContent(saved[0].name);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
    expect(exportButton()).toBeEnabled();
  });

  it("prévient quand le fichier est incomplet", async () => {
    // Arrange
    const user = userEvent.setup();
    request.mockResolvedValue(answer({ ...SKY, features: { hubs: false, positions: false } }));
    render(<AccountPanel user={ALICE} />);

    // Act
    await user.click(exportButton());

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("Export incomplet : tes centres n'ont pas pu être lus.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("montre la raison d'un refus de l'API, sans enregistrer de fichier", async () => {
    // Arrange
    const user = userEvent.setup();
    request.mockResolvedValue(answer({ detail: "Ta session a expiré : reconnecte-toi." }, 401));
    render(<AccountPanel user={ALICE} />);

    // Act
    await user.click(exportButton());

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("Ta session a expiré : reconnecte-toi.");
    expect(saved).toEqual([]);
  });

  it.each([
    ["la connexion est coupée", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["la réponse n'est pas celle de l'API", () => Promise.resolve(new Response("<html>", { status: 502 }))],
    ["le refus n'a pas de raison", () => Promise.resolve(answer({}, 500))],
  ])("prévient quand %s", async (_label, respond) => {
    // Arrange
    const user = userEvent.setup();
    request.mockImplementation(respond);
    render(<AccountPanel user={ALICE} />);

    // Act
    await user.click(exportButton());

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("Connexion perdue");
    expect(saved).toEqual([]);
  });
});

describe("Supprimer mon compte", () => {
  it("ne supprime rien au premier clic : dit ce qui sera perdu et demande le mot de passe", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={ALICE} />);
    expect(openButton()).toHaveAttribute("aria-expanded", "false");

    // Act
    await user.click(openButton());

    // Assert
    expect(openButton()).toHaveAttribute("aria-expanded", "true");
    const password = screen.getByLabelText("Mot de passe");
    expect(password).toBeRequired();
    expect(password).toHaveAttribute("autoComplete", "current-password");
    expect(password).toHaveAccessibleDescription(/effacés tout de suite, sans retour possible/);
    expect(actions.deleteAccount).not.toHaveBeenCalled();
  });

  it("envoie le mot de passe à l'action deleteAccount", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={ALICE} />);
    await user.click(openButton());

    // Act
    await user.type(screen.getByLabelText("Mot de passe"), "motdepasse");
    await user.click(confirmButton());

    // Assert
    expect(actions.deleteAccount).toHaveBeenCalledOnce();
    expect(actions.deleteAccount.mock.calls[0][1].get("password")).toBe("motdepasse");
  });

  it("n'envoie rien sans mot de passe", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={ALICE} />);
    await user.click(openButton());

    // Act
    await user.click(confirmButton());

    // Assert
    expect(actions.deleteAccount).not.toHaveBeenCalled();
  });

  it("annonce un refus dans une alerte", async () => {
    // Arrange
    const user = userEvent.setup();
    actions.deleteAccount.mockResolvedValue({ error: "Mot de passe incorrect : rien n'a été supprimé." });
    render(<AccountPanel user={ALICE} />);
    await user.click(openButton());

    // Act
    await user.type(screen.getByLabelText("Mot de passe"), "mauvais-mdp");
    await user.click(confirmButton());

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("rien n'a été supprimé");
  });

  it("bloque les boutons pendant la suppression", async () => {
    // Arrange
    const user = userEvent.setup();
    let finish: (state: DeleteAccountState) => void = () => {};
    actions.deleteAccount.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<AccountPanel user={ALICE} />);
    await user.click(openButton());
    await user.type(screen.getByLabelText("Mot de passe"), "motdepasse");

    // Act
    await user.click(confirmButton());

    // Assert
    expect(await screen.findByRole("button", { name: "Suppression…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Annuler" })).toBeDisabled();

    // Act
    finish({ error: null });

    // Assert
    expect(await screen.findByRole("button", { name: "Supprimer définitivement" })).toBeEnabled();
  });

  it("« Annuler » referme le formulaire et rend le focus au bouton d'origine", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<AccountPanel user={ALICE} />);
    await user.click(openButton());

    // Act
    await user.click(screen.getByRole("button", { name: "Annuler" }));

    // Assert
    expect(screen.queryByLabelText("Mot de passe")).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();
    expect(actions.deleteAccount).not.toHaveBeenCalled();
  });
});
