"use client";

import { useSearchParams } from "next/navigation";
import styles from "../public.module.css";

// Posts to /api/beta (works without JavaScript too); says plainly when the password was wrong.
export function BetaForm() {
  const q = useSearchParams();
  const wrong = q.get("wrong") === "1";
  return (
    <form method="post" action="/api/beta" className={styles.betaForm}>
      <input type="hidden" name="next" value={q.get("next") ?? "/home"} />
      <label htmlFor="beta-password">Beta password</label>
      <input id="beta-password" name="password" type="password" autoComplete="current-password" required aria-describedby={wrong ? "beta-wrong" : undefined} />
      {wrong && (
        <p id="beta-wrong" role="alert">
          That password didn&apos;t match. Check it and try again.
        </p>
      )}
      <button type="submit" className={styles.betaButton}>
        Continue
      </button>
    </form>
  );
}
