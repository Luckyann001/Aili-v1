import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installVoiceFakes } from "./voiceFakes";

// The stage director's cues (V1, Nov 2 2026) on the page: a named camera shot, a named overlay and a
// labelled animation from a scripted fake-director turn, and the "Simulated" label on a drone run.

const host = (p: Page) => p.locator("[data-viewer]");
const camera = async (p: Page) => (await host(p).getAttribute("data-camera"))!;

async function openDemo(page: Page) {
  await installVoiceFakes(page, { speakMs: 1500 });
  await page.goto("/learn?demo=1");
  await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
}

test.describe("stage director cues", () => {
  test.setTimeout(90_000);

  test("a camera shot, an overlay and an animation labelled illustrative while it moves", async ({ page }) => {
    await openDemo(page);
    const before = await camera(page);
    await page.getByText("Demo controls (testing only)").click();
    await page.getByRole("button", { name: "Fake turn: stage-cues" }).click();
    await expect(host(page)).toHaveAttribute("data-shot", "height-sensor", { timeout: 15000 });
    await expect.poll(() => camera(page), { timeout: 5000 }).not.toBe(before);
    // The overlay: the loop's three steps, still.
    const steps = page.getByRole("list", { name: "The feedback loop" });
    await expect(steps).toContainText("Measure");
    await expect(steps).toContainText("Correct");
    // The animation carries its label while it plays, then the label goes.
    const label = page.locator('[data-motion="illustrative"]');
    await expect(label).toContainText("Illustrative motion · not a simulation", { timeout: 10000 });
    await expect(label).toHaveCount(0, { timeout: 20000 });
    // Reset view hands the framing back to the scene.
    await page.getByRole("button", { name: /Reset view/ }).click();
    await expect(host(page)).toHaveAttribute("data-shot", "");
    expect(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze().then((r) => r.violations.map((v) => v.id))).toEqual([]);
  });

  test("a drone run is labelled simulated while it flies", async ({ page }) => {
    await openDemo(page);
    await page.getByRole("button", { name: /^Run( again)?$/ }).first().click();
    await expect(page.locator('[data-motion="simulated"]')).toContainText("Simulated · from the solver", { timeout: 5000 });
    await expect(page.locator('[data-motion="simulated"]')).toHaveCount(0, { timeout: 30000 });
  });

  test("under reduced motion nothing moves, so no motion label shows", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openDemo(page);
    await page.getByRole("button", { name: /^Run( again)?$/ }).first().click();
    // The run shows its end at once, so nothing is labelled as moving (a negative check: give it a second).
    await page.waitForTimeout(1000);
    await expect(page.locator("[data-motion]")).toHaveCount(0);
  });
});
