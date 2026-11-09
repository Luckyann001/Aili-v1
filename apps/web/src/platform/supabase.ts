import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

// Accounts (V1 part 5): Supabase's local stack in development, a cloud project later (with Lucky's
// approval). Off when the variables are not set: the site then works as before, without accounts.
// NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are public by design (row-level security
// protects the data); the service-role key is server-only (supabaseServer.ts).

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const accountsOn = () => SUPABASE_URL !== "" && SUPABASE_ANON_KEY !== "";

type BrowserClient = SupabaseClient;
let client: BrowserClient | null = null;
/** The browser's client (the signed-in learner's own session; it reads and writes only their rows). */
export function browserClient(): BrowserClient | null {
  if (!accountsOn() || typeof window === "undefined") return null;
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY) as unknown as SupabaseClient;
  return client;
}
