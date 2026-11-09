import type { Metadata } from "next";
import { Dashboard } from "./Dashboard";
import styles from "../home/home.module.css";

export const metadata: Metadata = { title: "Dashboard · AILI" };

// The learner's dashboard (V1 part 5): the module map, progress, what to review today, and sign-out.
export default function DashboardPage() {
  return (
    <div className={styles.wrap}>
      <h1>Your learning</h1>
      <Dashboard />
    </div>
  );
}
