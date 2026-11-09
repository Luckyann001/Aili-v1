"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dueToday, mapProgress, type LessonState, type ReviewItem } from "@aili/engine";
import { ModuleMap } from "@aili/schemas";
import { Button, ButtonLink } from "@/components/Button";
import { useAccount } from "@/platform/account";
import { stopLearnerSync } from "@/platform/learnerSync";
import { browserClient } from "@/platform/supabase";
import modulesJson from "../../../../../../content/modules.json";
import concepts from "../../../../../../content/robotics/concepts.json";
import styles from "../home/home.module.css";

// The dashboard (V1 part 5), from the learner's own rows: where each lesson stands on the module map,
// the quiz before and after each lesson, the concepts due for review today, and signing out. A lesson
// Aili does not have yet says "coming". Nothing here is shown for anyone else.

const MAP = ModuleMap.parse(modulesJson);
const TITLE = new Map((concepts as Array<{ id: string; title: string }>).map((c) => [c.id, c.title]));
const STATE_WORDS: Record<LessonState, string> = { finished: "Finished", started: "Started", "not started": "Not started", coming: "Coming" };

interface Data {
  progress: Record<string, "started" | "finished">;
  quizzes: Record<string, { before?: string; after?: string }>;
  due: ReviewItem[];
}

export function Dashboard() {
  const account = useAccount();
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    const db = browserClient();
    if (!db || typeof account !== "object") return;
    void (async () => {
      const [p, q, r] = await Promise.all([
        db.from("lesson_progress").select("lesson, status"),
        db.from("quiz_attempts").select("lesson, phase, correct, total, at").order("at"),
        db.from("review_items").select("concept, due_on, interval_days"),
      ]);
      const progress = Object.fromEntries(((p.data ?? []) as Array<{ lesson: string; status: "started" | "finished" }>).map((x) => [x.lesson, x.status]));
      const quizzes: Data["quizzes"] = {};
      for (const a of (q.data ?? []) as Array<{ lesson: string; phase: "before" | "after"; correct: number; total: number }>) (quizzes[a.lesson] ??= {})[a.phase] = `${a.correct} of ${a.total}`;
      setData({ progress, quizzes, due: dueToday((r.data ?? []) as ReviewItem[], new Date().toISOString().slice(0, 10)) });
    })();
  }, [account]);

  if (account === "off")
    return (
      <section className={styles.card}>
        <p>Accounts open with the beta. For now, you can try the demo lesson without one.</p>
        <ButtonLink href="/learn" variant="primary">
          Try the demo lesson
        </ButtonLink>
      </section>
    );
  if (account === "loading") return <p role="status">Loading your learning…</p>;
  if (account === "out")
    return (
      <section className={styles.card}>
        <p>Log in to see your learning.</p>
        <ButtonLink href="/login" variant="primary">
          Log in
        </ButtonLink>
      </section>
    );

  async function signOut() {
    stopLearnerSync();
    await browserClient()?.auth.signOut();
    router.push("/login");
  }

  const map = mapProgress(MAP, data?.progress ?? {});
  return (
    <>
      <section className={styles.card} aria-labelledby="review-today">
        <h2 id="review-today">Review today</h2>
        {!data ? (
          <p role="status">Loading…</p>
        ) : data.due.length === 0 ? (
          <p>Nothing to review today.</p>
        ) : (
          <ul>
            {data.due.map((d) => (
              <li key={d.concept}>{TITLE.get(d.concept) ?? d.concept}</li>
            ))}
          </ul>
        )}
      </section>
      {map.map((m) => (
        <section key={m.id} className={styles.card} aria-labelledby={`module-${m.n}`}>
          <h2 id={`module-${m.n}`}>
            Module {m.n}: {m.title}
          </h2>
          <ol>
            {m.lessons.map((l) => (
              <li key={l.n} data-lesson-state={l.state}>
                {l.lesson ? <Link href={`/learn?lesson=${l.lesson === "beginner-lever" ? "lever" : l.lesson}`}>{l.title}</Link> : l.title} · {STATE_WORDS[l.state]}
                {l.lesson && data?.quizzes[l.lesson] ? ` · quiz before ${data.quizzes[l.lesson]!.before ?? "not taken"}, after ${data.quizzes[l.lesson]!.after ?? "not taken"}` : ""}
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className={styles.note}>Signed in as {account.email ?? "you"}.</p>
      <Button onClick={() => void signOut()}>Sign out</Button>
    </>
  );
}
