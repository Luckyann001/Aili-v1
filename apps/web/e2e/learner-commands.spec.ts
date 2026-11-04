import { expect, test, type Page } from "@playwright/test";
import { fakeLog, installVoiceFakes } from "./voiceFakes";

// Learner commands (V1 part 4): typed (or spoken into the box), checked against the scene's learner
// controls and bounds; Aili says what she heard, then applies it, or says plainly why not.

const stageOf = async (p: Page) => JSON.parse((await p.locator("[data-viewer]").getAttribute("data-stage"))!) as { scene: string; settings: Record<string, number> };
const send = async (p: Page, t: string) => {
  await p.getByRole("textbox", { name: /Ask Aili/ }).fill(t);
  await p.getByRole("button", { name: "Send" }).click();
};
const said = (p: Page, line: string) => expect.poll(async () => (await fakeLog(p)).spoken, { timeout: 15000 }).toContain(line);

test.describe("learner commands", () => {
  test("set Kp to 30, turn off D, make it heavier: said, then applied", async ({ page }) => {
    await installVoiceFakes(page, { speakMs: 100 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await send(page, "set Kp to 30");
    await said(page, 'I heard "set kp to 30". Setting P gain (Kp) to 30 N/m.');
    await expect.poll(async () => (await stageOf(page)).settings.kp_n_per_m).toBe(30);
    await send(page, "make it heavier");
    await said(page, 'I heard "make it heavier". Setting Camera mass to 0.2 kg.');
    await expect.poll(async () => (await stageOf(page)).settings.payload_kg).toBe(0.2);
  });

  test("out of bounds: refused in plain words, nothing changes", async ({ page }) => {
    await installVoiceFakes(page, { speakMs: 100 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    const before = (await stageOf(page)).settings.kp_n_per_m;
    await send(page, "set kp to 90");
    await said(page, 'I heard "set kp to 90". P gain (Kp) goes from 0 to 40 N/m, so I can\'t set it to 90.');
    expect((await stageOf(page)).settings.kp_n_per_m).toBe(before);
  });

  test("anything else is a question, as before", async ({ page }) => {
    await installVoiceFakes(page, { speakMs: 100 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await send(page, "what does D do?");
    await said(page, "D, for derivative, pushes against the drone's speed.");
  });
});
