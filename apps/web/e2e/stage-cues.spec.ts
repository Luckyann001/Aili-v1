import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fakeLog, installVoiceFakes } from "./voiceFakes";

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

  test("a prepared cue waits for its word: the weight is highlighted as 'weight' is spoken, not as the sentence starts", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "timing, once");
    await installVoiceFakes(page, { speakMs: 3000, wordEvents: true });
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    // A timeline in the page: when each line starts, and when the highlight changes.
    await page.evaluate(() => {
      const w = window as unknown as { __cues: Array<{ t: number; line?: string; selected?: string }>; speechSynthesis: { speak: (u: { text: string }) => void } };
      w.__cues = [];
      const speak = w.speechSynthesis.speak.bind(w.speechSynthesis);
      w.speechSynthesis.speak = (u) => {
        w.__cues.push({ t: performance.now(), line: u.text });
        speak(u);
      };
      const host = document.querySelector("[data-viewer]")!;
      new MutationObserver(() => w.__cues.push({ t: performance.now(), selected: (host as HTMLElement).dataset.selected })).observe(host, { attributeFilter: ["data-selected"] });
    });
    await page.getByRole("group", { name: "Lesson" }).getByRole("button").click();
    await expect(page.locator("[data-viewer]")).toHaveAttribute("data-selected", "weight", { timeout: 30000 });
    const log = await page.evaluate(() => (window as unknown as { __cues: Array<{ t: number; line?: string; selected?: string }> }).__cues);
    const line = log.find((e) => e.line?.startsWith("Which is harder to hold out"))!;
    const lit = log.find((e) => e.selected === "weight" && e.t >= line.t)!;
    // "weight" is the 8th of 16 words: about 1.3 s into a 3 s line; never at its start, always before its end.
    expect(lit.t - line.t).toBeGreaterThan(900);
    expect(lit.t - line.t).toBeLessThan(2900);
  });

  test("pause and resume: an interrupt mid-sentence freezes the run; Continue carries on from that sentence", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "timing, once");
    await installVoiceFakes(page, { speakMs: 4000 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await page.getByRole("group", { name: "Lesson" }).getByRole("button").click();
    const LINE2 = "Many times a second it measures its height and decides how hard to spin its propellers.";
    await expect.poll(async () => (await fakeLog(page)).spoken.includes(LINE2), { timeout: 20000 }).toBe(true);
    await page.keyboard.press("Escape");
    await expect(host(page)).toHaveAttribute("data-paused", "yes");
    const t = await host(page).getAttribute("data-drone-t");
    await page.waitForTimeout(1000);
    expect(await host(page).getAttribute("data-drone-t")).toBe(t); // the run stands still
    await expect(page.locator("[data-motion]")).toHaveCount(0); // nothing is moving, so nothing is labelled
    const before = (await fakeLog(page)).spoken.length;
    await page.getByRole("group", { name: "Lesson" }).getByRole("button", { name: "Continue the lesson" }).click();
    await expect(host(page)).toHaveAttribute("data-paused", "no");
    await expect.poll(async () => (await fakeLog(page)).spoken.slice(before)[0], { timeout: 10000 }).toBe(LINE2); // from the sentence it stopped on
    await expect.poll(async () => Number(await host(page).getAttribute("data-drone-t")), { timeout: 5000 }).toBeGreaterThan(Number(t)); // the run plays on
    expect((await fakeLog(page)).spoken.filter((l) => l === "This drone has no pilot.")).toHaveLength(1); // not replayed from the start
  });

  test("while paused, the learner's own Run lets the pause go: the run plays", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "once");
    await installVoiceFakes(page, { speakMs: 4000 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await page.getByRole("group", { name: "Lesson" }).getByRole("button").click();
    await expect.poll(async () => (await fakeLog(page)).spoken.length, { timeout: 20000 }).toBeGreaterThan(1);
    await page.keyboard.press("Escape");
    await expect(host(page)).toHaveAttribute("data-paused", "yes");
    await page.getByRole("button", { name: /^Run( again)?$/ }).first().click();
    await expect(host(page)).toHaveAttribute("data-paused", "no");
    await expect.poll(async () => Number(await host(page).getAttribute("data-drone-t")), { timeout: 5000 }).toBeGreaterThan(0.5);
  });

  test("a dissolve with mapping: the ruler fades into the robot arm, and the mapping between their parts shows", async ({ page }, info) => {
    test.skip(info.project.name === "tablet", "desktop and phone");
    await installVoiceFakes(page, { speakMs: 40 });
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await page.getByRole("group", { name: "Lesson" }).getByRole("button").click();
    const replies = page.getByRole("group", { name: "Suggested replies" });
    await replies.getByRole("button", { name: "Far from you" }).click({ timeout: 20000 });
    const mapping = page.getByRole("region", { name: "How the two pictures map" });
    await expect(mapping).toContainText("Hand (grip)", { timeout: 30000 });
    await expect(mapping).toContainText("Servo body");
    await expect(mapping).toContainText("End weight");
    await expect.poll(async () => JSON.parse((await host(page).getAttribute("data-stage"))!).scene).toBe("base-joint-arm");
    await expect(page.locator("[data-safe-area]")).not.toHaveAttribute("data-dissolve", /./, { timeout: 5000 }); // the fade has finished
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
