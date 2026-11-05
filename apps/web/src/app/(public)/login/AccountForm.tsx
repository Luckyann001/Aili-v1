"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/platform/supabase";
import styles from "../public.module.css";

// Log in, or join with an invite code (V1 part 5). Joining asks the server to make the account (public
// sign-up is off), then signs in. Errors are said plainly; nothing is logged.

export function AccountForm({ mode }: { mode: "login" | "join" }) {
  const router = useRouter();
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "");
    const password = String(f.get("password") ?? "");
    const db = browserClient();
    if (!db) return setSay("Accounts aren't on for this site yet.");
    setBusy(true);
    setSay(null);
    try {
      if (mode === "join") {
        const res = await fetch("/api/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: String(f.get("code") ?? ""), email, password }) });
        const j = (await res.json().catch(() => ({}))) as { say?: string };
        if (!res.ok) return setSay(j.say ?? "Joining didn't work. Try again.");
      }
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) return setSay("That email and password didn't match. Check them and try again.");
      router.push("/dashboard");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.betaForm} aria-describedby={say ? "account-say" : undefined}>
      {mode === "join" && (
        <>
          <label htmlFor="account-code">Invite code</label>
          <input id="account-code" name="code" autoComplete="off" autoCapitalize="characters" required minLength={6} maxLength={32} />
        </>
      )}
      <label htmlFor="account-email">Email</label>
      <input id="account-email" name="email" type="email" autoComplete="email" required />
      <label htmlFor="account-password">Password{mode === "join" ? " (at least 10 characters)" : ""}</label>
      <input id="account-password" name="password" type="password" autoComplete={mode === "join" ? "new-password" : "current-password"} required minLength={mode === "join" ? 10 : 1} />
      {say && (
        <p id="account-say" role="alert">
          {say}
        </p>
      )}
      <button type="submit" className={styles.betaButton} disabled={busy}>
        {mode === "join" ? "Join the beta" : "Log in"}
      </button>
    </form>
  );
}
