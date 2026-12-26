import { expect, test, type Page } from "@playwright/test";
import { NOT_CONFIGURED } from "../lib/actions/types";
import { waitForSky } from "./helpers";

/*
 * Journeys of a visitor without an account, on the demo sky: what the unit
 * tests (jsdom) cannot show, because it needs a real browser: layout, focus,
 * keyboard, CSS media queries, localStorage across reloads. Nothing is saved in
 * demo mode; the journeys that need an account are listed in
 * docs/tests-de-bout-en-bout.md, to be run by hand.
 */

test.describe("clavier et liens d'évitement", () => {
  test("le premier Tab montre « Aller au contenu », qui mène à la zone principale", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);

    // Act
    await page.keyboard.press("Tab");

    // Assert: shown inside the window once focused.
    const skip = page.getByRole("link", { name: "Aller au contenu" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();

    // Act
    await page.keyboard.press("Enter");

    // Assert
    await expect(page.getByRole("main")).toBeFocused();
  });

  test("« Aller à la liste des paliers » ouvre la liste et place le focus sur son titre", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);

    // Act
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Aller à la liste des paliers" })).toBeFocused();
    await page.keyboard.press("Enter");

    // Assert
    await expect(page.getByRole("heading", { level: 2, name: "Liste des paliers" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Liste", pressed: true })).toBeVisible();
  });

  test("ouvre une étoile du ciel au clavier et rend le focus à l'étoile en fermant", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    const star = page.getByRole("button", { name: "Certification obtenue, Accessible" });
    await star.focus();

    // Act
    await page.keyboard.press("Enter");

    // Assert: the window takes the focus, so its actions are one Tab away.
    const dialog = page.getByRole("dialog", { name: "Palier : Certification obtenue" });
    await expect(dialog).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Fermer" })).toBeFocused();

    // Act
    await page.keyboard.press("Escape");

    // Assert
    await expect(dialog).toBeHidden();
    await expect(star).toBeFocused();
  });
});

test.describe("paliers en démonstration", () => {
  test("valide un palier depuis la liste et annonce ceux qu'il débloque", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await page.getByRole("button", { name: "Liste" }).click();
    await page.getByRole("button", { name: "Certification obtenue, Accessible" }).click();
    const panel = page.getByRole("region", { name: "Palier : Certification obtenue" });

    // Act
    await panel.getByRole("button", { name: "Valider ce palier" }).click();

    // Assert
    await expect(page.getByRole("status")).toHaveText(/^« Certification obtenue » atteint\. .*Passer lead/);
    await expect(page.getByRole("button", { name: "Certification obtenue, Atteinte" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Passer lead, Accessible" })).toBeVisible();
  });

  test("crée un palier au clavier sans que le focus quitte le formulaire", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    const opener = page.getByRole("button", { name: "Nouveau palier" });
    await opener.click();
    const form = page.getByRole("dialog", { name: "Nouveau palier" });
    await expect(form.getByRole("textbox", { name: "Titre" })).toBeFocused();

    // Act: Tab around the whole window and back to the title.
    await page.keyboard.type("Courir un trail");
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press("Tab");
      expect(await form.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await form.getByRole("textbox", { name: "Titre" }).press("Enter");

    // Assert
    await expect(form).toBeHidden();
    await expect(page.getByRole("status")).toHaveText("« Courir un trail » créé.");
    await expect(page.getByRole("dialog", { name: "Palier : Courir un trail" })).toBeVisible();
  });
});

test.describe("animations", () => {
  test("met les animations en pause et s'en souvient au rechargement", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    const halo = page.locator(".halo-achieved").first();
    await expect(halo).not.toHaveCSS("animation-name", "none");

    // Act
    await page.getByRole("button", { name: "Mettre les animations en pause" }).click();

    // Assert
    await expect(page.locator("html")).toHaveAttribute("data-animations", "paused");
    await expect(halo).toHaveCSS("animation-name", "none");

    // Act
    await page.reload();
    await waitForSky(page);

    // Assert
    await expect(page.getByRole("button", { name: "Mettre les animations en pause", pressed: true })).toBeVisible();
    await expect(page.locator(".halo-achieved").first()).toHaveCSS("animation-name", "none");
  });

  test("suit le réglage « réduire les animations » du système", async ({ page }) => {
    // Arrange
    await page.emulateMedia({ reducedMotion: "reduce" });

    // Act
    await page.goto("/");
    await waitForSky(page);

    // Assert: stopped without touching the pause button.
    await expect(page.locator(".halo-achieved").first()).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("button", { name: "Mettre les animations en pause", pressed: false })).toBeVisible();
  });
});

test.describe("vue choisie", () => {
  test("rouvre la liste choisie lors de la visite précédente", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await page.getByRole("button", { name: "Liste" }).click();

    // Act
    await page.reload();

    // Assert
    await expect(page.getByRole("heading", { level: 2, name: "Liste des paliers" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Constellations de tes paliers" })).toHaveCount(0);
  });
});

test.describe("connexion et inscription, sans comptes activés", () => {
  test("explique que les comptes ne sont pas activés et désactive l'envoi", async ({ page }) => {
    // Act
    await page.goto("/login");

    // Assert
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(NOT_CONFIGURED)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Connexion", exact: true })).toBeDisabled();
  });

  test("passe de la connexion à l'inscription, où le mot de passe porte sa consigne", async ({ page }) => {
    // Arrange
    await page.goto("/login");

    // Act
    await page.getByRole("main").getByRole("link", { name: "Inscription" }).click();

    // Assert
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole("heading", { level: 1, name: "Crée ton ciel" })).toBeVisible();
    // Cache Components keeps the previous page, hidden, in the document: its own
    // password field matches the label too, so only the visible one is taken.
    await expect(page.getByLabel("Mot de passe").filter({ visible: true })).toHaveAccessibleDescription(
      "8 caractères minimum.",
    );
  });
});

test.describe("compte et données personnelles, sans comptes activés", () => {
  test("montre l'export et la suppression, désactivés", async ({ page }) => {
    // Act
    await page.goto("/compte");
    await page.getByRole("button", { name: "Supprimer mon compte" }).click();

    // Assert
    await expect(page.getByText(NOT_CONFIGURED)).toBeVisible();
    await expect(page.getByRole("button", { name: "Exporter mes données" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Supprimer définitivement" })).toBeDisabled();
  });

  test("ouvre et referme la confirmation de suppression au clavier", async ({ page }) => {
    // Arrange
    await page.goto("/compte");
    const opener = page.getByRole("button", { name: "Supprimer mon compte" });
    await opener.focus();

    // Act: the password comes right after the button that asks for it.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");

    // Assert
    await expect(page.getByLabel("Mot de passe")).toBeFocused();

    // Act
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    // Assert
    await expect(page.getByLabel("Mot de passe")).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("la page de confidentialité s'ouvre depuis le ciel et se lit jusqu'en bas", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);

    // Act
    await page.getByRole("link", { name: "Confidentialité" }).click();

    // Assert
    await expect(page).toHaveURL(/\/confidentialite$/);
    await expect(page).toHaveTitle("Confidentialité · Constellation");

    // Act: with the wheel, as a visitor would; the page scrolls inside <main>.
    const back = page.getByRole("link", { name: "Retour au ciel" });
    await expect(back).not.toBeInViewport();
    await page.getByRole("heading", { level: 1 }).hover();
    await page.mouse.wheel(0, 5000);

    // Assert
    await expect(back).toBeInViewport();
  });
});

test.describe("petit écran (320 px de large, RGAA 10.11)", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  /** What sticks out of the window on the right, in the main zone: nothing is expected. */
  const overflowing = (page: Page) =>
    page.getByRole("main").evaluate((main) =>
      [...main.querySelectorAll("*")]
        .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 0.5)
        .map((element) => `${element.tagName} ${element.textContent?.trim().slice(0, 30)}`),
    );

  test("la barre d'outils et la légende du ciel tiennent dans la fenêtre", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    await page.getByRole("button", { name: "Réduire le panneau" }).click();

    // Assert
    expect(await overflowing(page)).toEqual([]);
    for (const name of ["Liste", "Mettre les animations en pause", "Nouveau palier"]) {
      await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByText("Verrouillée")).toBeInViewport({ ratio: 1 });
  });

  test("la liste commence sous la barre d'outils, sans que le bandeau la recouvre", async ({ page }) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    await page.getByRole("button", { name: "Réduire le panneau" }).click();

    // Act
    await page.getByRole("button", { name: "Liste" }).click();

    // Assert
    const banner = await page.getByText("Ciel de démonstration").locator("..").boundingBox();
    const toolbar = await page.getByRole("button", { name: "Nouveau palier" }).boundingBox();
    const title = await page.getByRole("heading", { level: 2, name: "Liste des paliers" }).boundingBox();
    expect(title!.y).toBeGreaterThanOrEqual(banner!.y + banner!.height);
    expect(title!.y).toBeGreaterThanOrEqual(toolbar!.y + toolbar!.height);
    expect(await overflowing(page)).toEqual([]);
  });
});

test.describe("petite fenêtre (320 × 400 px)", () => {
  test.use({ viewport: { width: 320, height: 400 } });

  // The body does not scroll (globals.css): each page must scroll inside its <main>.
  for (const [path, last] of [
    ["/login", "Confidentialité"],
    ["/register", "Confidentialité"],
    ["/compte", "Confidentialité"],
    ["/compte/supprime", "Retour au ciel"],
    ["/page-inexistante", "Retour au ciel"],
  ]) {
    test(`${path} défile jusqu'à son dernier lien, sans déborder à droite`, async ({ page }) => {
      // Arrange
      await page.goto(path);
      const main = page.getByRole("main");
      await main.hover();

      // Act
      await page.mouse.wheel(0, 5000);

      // Assert
      await expect(main.getByRole("link", { name: last })).toBeInViewport({ ratio: 1 });
      expect(await main.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    });
  }
});

test.describe("page introuvable", () => {
  test("répond 404 en français, et « Aller au contenu » y trouve sa cible", async ({ page }) => {
    // Act
    const response = await page.goto("/page-inexistante");

    // Assert
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle("Page introuvable · Constellation");
    await expect(page.getByRole("heading", { level: 1, name: "Cette page n'existe pas" })).toBeVisible();

    // Act
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    // Assert
    await expect(page.getByRole("main")).toBeFocused();

    // Act
    await page.getByRole("link", { name: "Retour au ciel" }).click();

    // Assert
    await waitForSky(page);
  });
});
