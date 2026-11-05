import type { Metadata } from "next";
import { Suspense } from "react";
import styles from "../public.module.css";
import { BetaForm } from "./BetaForm";

export const metadata: Metadata = { title: "Beta · AILI" };

// The beta site's password page (V1 part 5). Shown only where the site has a beta password.
export default function BetaPage() {
  return (
    <div className={styles.wrap}>
      <h1>AILI beta</h1>
      <p className={styles.lead}>This site is for invited beta learners. Enter the beta password you were given.</p>
      <Suspense>
        <BetaForm />
      </Suspense>
    </div>
  );
}
