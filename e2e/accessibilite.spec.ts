import { expect, test } from "@playwright/test";
import { audit, waitForSky } from "./helpers";

/*
 * Automatic accessibility audit (axe-core, WCAG 2.2 A and AA) of each page and
 * of the windows that open over them. axe only finds part of the problems:
 * many criteria need a person's judgement, so the full RGAA audit, by hand,
 * stays to be done (docs/tests-de-bout-en-bout.md).
 */

test.describe("audit axe, WCAG 2.2 A et AA", () => {
  test("ciel de démonstration", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);

    // Act & Assert
    await audit(page, testInfo, "ciel");
  });

  test("vue en liste du ciel", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/");
    await page.getByRole("button", { name: "Liste" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Liste des paliers" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "liste");
  });

  test("fenêtre d'un palier, ouverte dans le ciel", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    await page.getByRole("button", { name: "Certification obtenue, Accessible" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Palier : Certification obtenue" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "fenetre-palier");
  });

  test("formulaire « Nouveau palier »", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/");
    await waitForSky(page);
    await page.getByRole("button", { name: "Nouveau palier" }).click();
    await expect(page.getByRole("dialog", { name: "Nouveau palier" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "formulaire-palier");
  });

  test("page de connexion", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "connexion");
  });

  test("page d'inscription", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/register");
    await expect(page.getByRole("heading", { level: 1, name: "Crée ton ciel" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "inscription");
  });

  test("page « Mon compte », formulaire de suppression ouvert", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/compte");
    await page.getByRole("button", { name: "Supprimer mon compte" }).click();
    await expect(page.getByLabel("Mot de passe")).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "compte");
  });

  test("page « Compte supprimé »", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/compte/supprime");
    await expect(page.getByRole("heading", { level: 1, name: "Ton compte est supprimé" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "compte-supprime");
  });

  test("page de confidentialité", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/confidentialite");
    await expect(page.getByRole("heading", { level: 1, name: "Confidentialité" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "confidentialite");
  });

  test("page 404", async ({ page }, testInfo) => {
    // Arrange
    await page.goto("/page-inexistante");
    await expect(page.getByRole("heading", { level: 1, name: "Cette page n'existe pas" })).toBeVisible();

    // Act & Assert
    await audit(page, testInfo, "404");
  });
});
