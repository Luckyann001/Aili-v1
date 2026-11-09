import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

// Accounts, against Supabase's LOCAL stack (V1 part 5): /join, /login, the dashboard and the quizzes.
// Needs `supabase start` first (from the repository root). The stack's address and its local demo keys
// are read here with `supabase status` and handed to the server through `env`, never on a command line,
// never printed; no .env file is read or written. Its own build folder and port. Never a cloud project.
const PORT = 3500;

function localStack(): Record<string, string> {
  let out = "";
  try {
    out = execFileSync("supabase", ["status", "-o", "env"], { cwd: "../..", encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("The local Supabase stack is not running: run `supabase start` from the repository root first.");
  }
  const v = Object.fromEntries(out.split("\n").map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m![1]!, m![2]!]));
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(v.API_URL ?? "")) throw new Error("The Supabase stack found is not a local one: refusing to test against it.");
  return { NEXT_PUBLIC_SUPABASE_URL: v.API_URL!, NEXT_PUBLIC_SUPABASE_ANON_KEY: v.ANON_KEY!, SUPABASE_SERVICE_ROLE_KEY: v.SERVICE_ROLE_KEY! };
}

const stack = localStack();
// The tests seed invite codes and remove their own users with the local service key.
Object.assign(process.env, { AILI_TEST_SUPABASE_URL: stack.NEXT_PUBLIC_SUPABASE_URL, AILI_TEST_SUPABASE_SERVICE_KEY: stack.SUPABASE_SERVICE_ROLE_KEY });

export default defineConfig({
  testDir: "e2e-accounts",
  reporter: [["list"]],
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
  webServer: {
    command: `npm run build && npx next start --port ${PORT}`,
    env: { ...stack, AILI_DIST_DIR: ".next-accounts", NEXT_PUBLIC_AILI_INCLUDE_DRAFTS: "1", NEXT_PUBLIC_AILI_FAKE_DIRECTOR: "0", NEXT_PUBLIC_AILI_DEMO_TOOLS: "0" },
    url: `http://localhost:${PORT}/home`,
    timeout: 300_000,
    reuseExistingServer: false,
  },
});
