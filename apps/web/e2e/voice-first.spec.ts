import { expect, test, type Page } from "@playwright/test";
import { fakeLog, installVoiceFakes } from "./voiceFakes";

// Voice-first (V1 part 2) without any key: the greeting after the first tap, a provider voice (the
// silent fake, cookie aili-e2e-speech=fake, test builds only) whose word timings drive the lesson, the
// fallback chain said plainly, the session limit, and prepared lines fetched once.

const status = (p: Page) => p.locator('p[role="status"][data-state]');
const voiceBtn = (p: Page) => p.locator("button[data-state]:visible");
const lessonChip = (p: Page) => p.getByRole("group", { name: "Lesson" }).getByRole("button");
const hint = (p: Page, text: string | RegExp) => p.getByText(text);

async function fakeVoice(page: Page) {
  await page.context().addCookies([{ name: "aili-e2e-speech", value: "fake", url: "http://localhost:3200" }]);
}
/** Every line the page asked the provider for. */
function speechRequests(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/speech") && r.method() === "POST") asked.push((r.postDataJSON() as { text: string }).text);
  });
  return asked;
}

test.describe("voice-first", () => {
  test.setTimeout(90_000);

  test("the first tap: Aili greets by voice, then listens; never again in this browser", async ({ page }) => {
    await installVoiceFakes(page, { greeted: false, recognition: "downloadable", listenMs: 10000, consent: { choice: "voice", mode: "online" }, speakMs: 200 });
    await page.goto("/learn?lesson=lever");
    await expect(page.getByRole("group", { name: "Lesson" })).toBeVisible({ timeout: 20000 });
    await voiceBtn(page).click();
    await expect.poll(async () => (await fakeLog(page)).spoken, { timeout: 10000 }).toContain("Hi, I'm Aili.");
    await expect(status(page)).toHaveText("Listening (online speech service)", { timeout: 10000 });
    expect(await page.evaluate(() => localStorage.getItem("aili.voice.greeted"))).toBe("1");
    // A new visit: the mic listens straight away.
    await page.reload();
    await expect(page.getByRole("group", { name: "Lesson" })).toBeVisible({ timeout: 20000 });
    const before = (await fakeLog(page)).spoken.length;
    await voiceBtn(page).click();
    await expect(status(page)).toHaveText("Listening (online speech service)", { timeout: 10000 });
    expect((await fakeLog(page)).spoken.slice(before)).not.toContain("Hi, I'm Aili.");
  });

  test("with a provider voice, the lesson plays on its audio (not the browser's voice) and its cues follow the words", async ({ page }) => {
    await fakeVoice(page);
    await installVoiceFakes(page, { speakMs: 200 });
    const asked = speechRequests(page);
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await lessonChip(page).click();
    await expect(page.getByText("Here is a ruler held out at one end, with a weight resting on it.")).toBeVisible({ timeout: 15000 });
    // The hand is highlighted on its word in the second sentence, from the provider's timings.
    await expect(page.locator("[data-viewer]")).toHaveAttribute("data-selected", "hand", { timeout: 20000 });
    expect(asked).toContain("Here is a ruler held out at one end, with a weight resting on it.");
    expect((await fakeLog(page)).spoken).toEqual([]); // the browser's voice was not used
  });

  test("the provider fails: the same line is said in the browser's voice, and the page says what changed", async ({ page }) => {
    await fakeVoice(page);
    await installVoiceFakes(page, { speakMs: 200 });
    await page.route("**/api/speech", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 502, json: { reason: "provider" } }) : r.fallback()));
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await lessonChip(page).click();
    await expect.poll(async () => (await fakeLog(page)).spoken, { timeout: 15000 }).toContain("Here is a ruler held out at one end, with a weight resting on it.");
    await expect(hint(page, "Aili's voice isn't available right now, so you'll hear your browser's voice instead.")).toBeVisible();
  });

  test("the session's voice time is used up: the browser's voice, said plainly", async ({ page }) => {
    await fakeVoice(page);
    await installVoiceFakes(page, { speakMs: 200 });
    await page.route("**/api/speech", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 429, json: { reason: "session-limit" } }) : r.fallback()));
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await lessonChip(page).click();
    await expect(hint(page, "This session's time with Aili's voice is used up, so you'll hear your browser's voice instead.")).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await fakeLog(page)).spoken.length, { timeout: 15000 }).toBeGreaterThan(0);
  });

  test("a prepared line is fetched once: Continue after a stop replays it from the page's cache", async ({ page }) => {
    await fakeVoice(page);
    await installVoiceFakes(page, { speakMs: 200 });
    const asked = speechRequests(page);
    await page.goto("/learn?lesson=lever");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await lessonChip(page).click();
    const FIRST = "Here is a ruler held out at one end, with a weight resting on it.";
    await expect(page.getByText(FIRST)).toBeVisible({ timeout: 15000 });
    await page.keyboard.press("Escape");
    await lessonChip(page).filter({ hasText: "Continue the lesson" }).click({ timeout: 10000 });
    await expect(page.getByText(FIRST)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    expect(asked.filter((t) => t === FIRST)).toHaveLength(1);
  });
});
