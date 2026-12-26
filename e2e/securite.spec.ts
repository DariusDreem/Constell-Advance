import { expect, test, type Page } from "@playwright/test";
import { waitForSky } from "./helpers";

/*
 * Content-Security-Policy in a real browser, on the production build: every
 * script of the site must run under the policy (a script without its nonce
 * would be blocked and the page would stop working), and what the policy
 * forbids must really be blocked. Unit tests check the header; only a browser
 * says whether the pages work with it.
 */

/** Collects the violations the browser reports, from the first byte of the page. */
async function watchViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { cspViolations: string[] }).cspViolations = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations);
}

test.describe("Content-Security-Policy", () => {
  test("le ciel se charge et s'utilise sans aucune violation", async ({ page }) => {
    // Arrange
    const violations = await watchViolations(page);

    // Act
    const response = await page.goto("/");
    await waitForSky(page);
    await page.getByRole("button", { name: "Liste" }).click();
    await page.getByRole("button", { name: "Nouveau palier" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();

    // Assert
    expect(response?.headers()["content-security-policy"]).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
    expect(await violations()).toEqual([]);
  });

  test("les pages de connexion et d'inscription s'affichent sans violation", async ({ page }) => {
    // Arrange
    const violations = await watchViolations(page);

    // Act
    await page.goto("/login");
    await page.getByRole("link", { name: "Inscription" }).first().click();
    await expect(page).toHaveURL(/\/register$/);

    // Assert
    expect(await violations()).toEqual([]);
  });

  test("les pages du compte et de confidentialité s'affichent sans violation", async ({ page }) => {
    // Arrange
    const violations = await watchViolations(page);

    // Act
    await page.goto("/compte");
    await page.getByRole("button", { name: "Supprimer mon compte" }).click();
    await page.getByRole("link", { name: "Confidentialité" }).click();
    await expect(page).toHaveURL(/\/confidentialite$/);

    // Assert
    expect(await violations()).toEqual([]);
  });

  test("la page 404 s'affiche sans violation", async ({ page }) => {
    // Arrange: Next.js's default 404 page had an inline style without nonce, blocked.
    const violations = await watchViolations(page);

    // Act
    const response = await page.goto("/page-inexistante");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Assert
    expect(response?.status()).toBe(404);
    expect(response?.headers()["content-security-policy"]).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
    expect(await violations()).toEqual([]);
  });

  test("la documentation Swagger fonctionne sous sa propre politique", async ({ page }) => {
    // Arrange: the page loads Swagger UI from jsDelivr (pinned version, SRI).
    const violations = await watchViolations(page);

    // Act
    const response = await page.goto("/api/docs");
    await expect(page.getByRole("heading", { name: /Constellation API/ })).toBeVisible();
    await page.getByRole("button", { name: /GET \/sky/ }).first().click();

    // Assert
    expect(response?.headers()["content-security-policy"]).toMatch(/script-src 'sha256-[^']+' https:/);
    expect(await violations()).toEqual([]);
  });

  test("donne un nouveau nonce à chaque chargement", async ({ request }) => {
    // Act
    const nonces = await Promise.all(
      [1, 2].map(async () => {
        const response = await request.get("/login");
        return /'nonce-([^']+)'/.exec(response.headers()["content-security-policy"] ?? "")?.[1];
      }),
    );

    // Assert
    expect(nonces[0]).toBeTruthy();
    expect(nonces[0]).not.toBe(nonces[1]);
  });

  test("bloque un gestionnaire inline et une image d'un autre site", async ({ page }) => {
    // Arrange
    const violations = await watchViolations(page);
    await page.goto("/login");

    // Act: what an injected piece of HTML would try.
    await page.evaluate(() => {
      const trap = document.createElement("div");
      trap.setAttribute("onclick", "window.injected = true");
      document.body.append(trap);
      trap.click();
      const pixel = document.createElement("img");
      pixel.src = "https://example.com/pixel.png";
      document.body.append(pixel);
    });

    // Assert
    await expect.poll(violations).toEqual(
      expect.arrayContaining(["script-src-attr inline", "img-src https://example.com/pixel.png"]),
    );
    expect(await page.evaluate(() => (window as unknown as { injected?: boolean }).injected)).toBeUndefined();
  });
});
