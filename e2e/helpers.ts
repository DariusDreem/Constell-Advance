import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";

/** The sky's drawing, once laid out: its layer fades in (opacity 0 → 1) when measured. */
export async function waitForSky(page: Page): Promise<void> {
  const sky = page.getByRole("group", { name: "Constellations de tes paliers" });
  await expect(sky).toBeVisible();
  await expect
    .poll(() => sky.locator(":scope > g").first().evaluate((layer) => getComputedStyle(layer).opacity))
    .toBe("1");
}

/** The axe-core rules of WCAG 2.0, 2.1 and 2.2, levels A and AA: what RGAA 4.1.2 builds on. */
const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Audits the page as it is now with axe-core. Every result is attached to the
 * report (axe-<name>.json); the test fails on « serious » or « critical »
 * violations only, as the work order asks: the others are listed there to be
 * reviewed by hand.
 */
export async function audit(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
  await testInfo.attach(`axe-${name}.json`, {
    body: JSON.stringify(
      { violations: results.violations, incomplete: results.incomplete, passes: results.passes.length },
      null,
      2,
    ),
    contentType: "application/json",
  });
  const blocking = results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}) : ${violation.help} → ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(" ; ")}`,
    );
  expect(blocking, "violations axe graves ou critiques").toEqual([]);
}
