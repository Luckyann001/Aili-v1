import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { installVoiceFakes } from "../e2e/voiceFakes";

// Accounts on Supabase's LOCAL stack (V1 part 5): joining with an invite code, logging in, the
// dashboard, signing out, and the quiz before a lesson saved to the account. Each test seeds its own
// invite code and removes its own users afterwards. Never a cloud project (the config refuses one).

const admin = createClient(process.env.AILI_TEST_SUPABASE_URL!, process.env.AILI_TEST_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const made: string[] = [];
const PASSWORD = "a long test password";

async function code(uses = 1) {
  const c = `E2E-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const { error } = await admin.from("invite_codes").insert({ code: c, uses_left: uses, note: "e2e test" });
  if (error) throw new Error(`seeding an invite code failed: ${error.message}`);
  return c;
}
const email = () => `learner-${Math.random().toString(36).slice(2, 10)}@example.test`;

async function join(page: Page, c: string, e: string) {
  await page.goto("/join");
  await page.getByLabel("Invite code").fill(c);
  await page.getByLabel("Email").fill(e);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("button", { name: "Join the beta" }).click();
}

test.afterAll(async () => {
  const { data } = await admin.auth.admin.listUsers();
  for (const u of data.users.filter((x) => x.email?.endsWith("@example.test") && x.email.startsWith("learner-"))) await admin.auth.admin.deleteUser(u.id);
  await admin.from("invite_codes").delete().like("code", "E2E-%");
  void made;
});

test.describe("accounts (local Supabase)", () => {
  test("join with an invite code: the dashboard, the module map, review today; sign out; log in again", async ({ page }) => {
    const e = email();
    await join(page, await code(), e);
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    await expect(page.getByRole("heading", { name: "Your learning" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Module 1: Feedback control and PID" })).toBeVisible();
    await expect(page.locator('[data-lesson-state="coming"]').first()).toContainText("Coming");
    await expect(page.getByText("Nothing to review today.")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("Email").fill(e);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    await expect(page.getByText(`Signed in as ${e}.`)).toBeVisible();
  });

  test("a used-up or unknown code: no account, said plainly; a wrong password: said plainly", async ({ page }) => {
    const c = await code(1);
    await join(page, c, email());
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    await page.getByRole("button", { name: "Sign out" }).click();
    const second = email();
    await join(page, c, second);
    await expect(page.getByRole("alert")).toHaveText("That invite code didn't work. Check it, or ask for a new one.");
    await join(page, "NO-SUCH-CODE", email());
    await expect(page.getByRole("alert")).toHaveText("That invite code didn't work. Check it, or ask for a new one.");
    const { data } = await admin.auth.admin.listUsers();
    expect(data.users.some((u) => u.email === second)).toBe(false);
    await page.goto("/login");
    await page.getByLabel("Email").fill(second);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert")).toHaveText("That email and password didn't match. Check them and try again.");
  });

  test("the quiz before the lesson: answered, saved to the account, then the lesson starts; the dashboard shows it", async ({ page }) => {
    await installVoiceFakes(page, { speakMs: 100 });
    await join(page, await code(), email());
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });
    await page.goto("/learn?lesson=drone-pid");
    await expect(page.locator('[data-viewer="ready"]')).toBeVisible({ timeout: 20000 });
    await page.getByRole("group", { name: "Lesson" }).getByRole("button").click();
    const quiz = page.getByRole("form", { name: "Quiz before the lesson" });
    await expect(quiz).toBeVisible({ timeout: 10000 });
    await quiz.getByLabel("A little below its target").check();
    await quiz.getByLabel("How fast the drone is moving").check();
    await quiz.getByRole("button", { name: "Start the lesson" }).click();
    await expect(quiz).toHaveCount(0);
    await expect(page.getByText("This drone has no pilot.").first()).toBeVisible({ timeout: 15000 });
    await page.goto("/dashboard");
    await expect(page.getByText("quiz before 2 of 4, after not taken").first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-lesson-state="started"]').first()).toContainText("Started");
  });
});
