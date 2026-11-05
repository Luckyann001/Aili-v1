import type { Metadata } from "next";
import Link from "next/link";
import { accountsOn } from "@/platform/supabase";
import styles from "../public.module.css";
import { AccountForm } from "../login/AccountForm";

export const metadata: Metadata = { title: "Join the beta · AILI" };

// Join the beta with an invite code (V1 part 5): the only way to make an account.
export default function JoinPage() {
  return (
    <div className={styles.wrap}>
      <h1>Join the beta</h1>
      {accountsOn() ? (
        <>
          <p className={styles.lead}>Enter the invite code you were given, your email and a password.</p>
          <AccountForm mode="join" />
          <p className={styles.lead}>
            Already joined? <Link href="/login">Log in</Link>.
          </p>
        </>
      ) : (
        <p className={styles.lead}>Joining opens with the beta. For now, you can try the demo lesson without an account.</p>
      )}
    </div>
  );
}
