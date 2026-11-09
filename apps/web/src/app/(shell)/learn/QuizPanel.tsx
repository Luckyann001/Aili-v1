"use client";

import { useState, type FormEvent } from "react";
import { scoreQuiz } from "@aili/engine";
import type { Quiz } from "@aili/schemas";
import { Button } from "@/components/Button";
import type { QuizAttempt } from "@/platform/progress";
import styles from "./learn.module.css";

// The short quiz before a lesson and again after it (V1 part 5): "do they understand more?" Before the
// lesson nothing is explained (so it never teaches the answers); after it, the score, the score before,
// and a one-line reason for each question. Every question has "Not sure"; an unanswered one counts as not
// right. Saved to the learner's account by the caller.

export function QuizPanel({ quiz, phase, before, onDone, onSkip }: { quiz: Quiz; phase: "before" | "after"; before?: QuizAttempt; onDone: (a: QuizAttempt) => void; onSkip: () => void }) {
  const [done, setDone] = useState<QuizAttempt | null>(null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const answers = Object.fromEntries(quiz.questions.map((q) => [q.id, String(f.get(q.id) ?? "")]));
    const s = scoreQuiz(quiz, answers);
    const a = { phase, correct: s.correct, total: s.total, answers };
    if (phase === "before") return onDone(a);
    setDone(a);
  }

  if (done)
    return (
      <section className={styles.quiz} aria-label="Quiz results">
        <h2>
          {done.correct} of {done.total} right
          {before ? ` (before the lesson: ${before.correct} of ${before.total})` : ""}
        </h2>
        <ol>
          {quiz.questions.map((q) => (
            <li key={q.id}>
              <strong>{q.text}</strong> {done.answers[q.id] === q.correct ? "Right." : "Not this time."} {q.explain}
            </li>
          ))}
        </ol>
        <Button variant="primary" onClick={() => onDone(done)}>
          Done
        </Button>
      </section>
    );

  return (
    <form className={styles.quiz} aria-label={phase === "before" ? "Quiz before the lesson" : "Quiz after the lesson"} onSubmit={submit}>
      <h2>{phase === "before" ? "Before we start: four quick questions" : "Now the same four questions again"}</h2>
      <p>{phase === "before" ? "Answer what you think. It isn't a test: it shows what the lesson changes." : "Answer what you think now."}</p>
      {quiz.questions.map((q) => (
        <fieldset key={q.id}>
          <legend>{q.text}</legend>
          {q.choices.map((c) => (
            <label key={c.id}>
              <input type="radio" name={q.id} value={c.id} /> {c.label}
            </label>
          ))}
        </fieldset>
      ))}
      <div className={styles.quizActions}>
        <Button type="submit" variant="primary">
          {phase === "before" ? "Start the lesson" : "See how I did"}
        </Button>
        <Button type="button" onClick={onSkip}>
          Skip the quiz
        </Button>
      </div>
    </form>
  );
}
