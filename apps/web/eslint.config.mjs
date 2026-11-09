import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-nodrafts/**", // the no-drafts production test's build output
    ".next-e2e/**", // the main e2e production build output
    ".next-demo/**", // the founder demo mode test build output
    ".next-accounts/**", // the accounts test build output (local Supabase)
    "test-results/**", // Playwright output (failure traces hold bundled scripts)
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
