"use client";

import { useEffect, useState } from "react";
import { accountsOn, browserClient } from "./supabase";

// Who is signed in (V1 part 5): "off" when accounts are not on for this site, "out" when nobody is
// signed in, else the learner's ID. "loading" until the browser's session has been read.

export type AccountState = "off" | "loading" | "out" | { id: string; email: string | null };

export function useAccount(): AccountState {
  const [state, setState] = useState<AccountState>(() => (accountsOn() ? "loading" : "off"));
  useEffect(() => {
    const db = browserClient();
    if (!db) return;
    const set = (u: { id: string; email?: string | null } | null | undefined) => setState(u ? { id: u.id, email: u.email ?? null } : "out");
    void db.auth.getUser().then(({ data }) => set(data.user));
    const { data } = db.auth.onAuthStateChange((_e, session) => set(session?.user));
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}
