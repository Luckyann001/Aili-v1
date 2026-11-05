import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/Button";
import { accountsOn } from "@/platform/supabase";
import styles from "../public.module.css";
import { AccountForm } from "./AccountForm";

export const metadata: Metadata = { title: "Log in · AILI" };

// Log in (V1 part 5). Without accounts on this site (no Supabase settings), it says so and offers the demo.
export default function LoginPage() {
  if (!accountsOn())
    return (
      <div className={styles.wrap}>
        <h1>Log in</h1>
        <p className={styles.lead}>Sign-in opens with the beta. For now, you can try the demo lesson without an account.</p>
        <div className={styles.actions}>
          <ButtonLink href="/learn" variant="primary">
            Try the demo lesson
          </ButtonLink>
        </div>
      </div>
    );
  return (
    <div className={styles.wrap}>
      <h1>Log in</h1>
      <AccountForm mode="login" />
      <p className={styles.lead}>
        Invited to the beta? <Link href="/join">Join with your invite code</Link>.
      </p>
    </div>
  );
}
