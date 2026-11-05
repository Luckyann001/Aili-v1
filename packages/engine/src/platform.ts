import type { ModuleMap, Quiz } from "@aili/schemas";

// Platform basics (V1 part 5), as pure functions: scoring the quiz before and after a lesson, the
// spaced-review schedule ("review today"), and where each lesson on the module map stands.

export interface QuizScore {
  correct: number;
  total: number;
  /** Per concept: whether the question about it was answered right (for the dashboard and review). */
  byConcept: Record<string, boolean>;
}

/** Scores answers ({question id: choice id}); a missing answer or "Not sure" counts as not right. */
export function scoreQuiz(quiz: Quiz, answers: Record<string, string>): QuizScore {
  const byConcept: Record<string, boolean> = {};
  let correct = 0;
  for (const q of quiz.questions) {
    const right = answers[q.id] === q.correct;
    if (right) correct++;
    byConcept[q.concept] = (byConcept[q.concept] ?? true) && right;
  }
  return { correct, total: quiz.questions.length, byConcept };
}

export interface ReviewItem {
  concept: string;
  /** YYYY-MM-DD. */
  due_on: string;
  interval_days: number;
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * The next review of a concept after an answer: right doubles the interval (1, 2, 4 … up to 30 days);
 * wrong or "Not sure" brings it back tomorrow. Spaced review, a little each visit, before forgetting.
 */
export function nextReview(prev: ReviewItem | null, concept: string, right: boolean, today: string): ReviewItem {
  const interval = right ? Math.min(30, prev ? prev.interval_days * 2 : 1) : 1;
  return { concept, interval_days: interval, due_on: addDays(today, interval) };
}

/** The concepts due for review today (or overdue), oldest first. */
export const dueToday = (items: readonly ReviewItem[], today: string) => items.filter((i) => i.due_on <= today).sort((a, b) => a.due_on.localeCompare(b.due_on));

export type LessonState = "finished" | "started" | "not started" | "coming";

/** Each lesson on the map with its state: a lesson Aili does not have yet is "coming". */
export function mapProgress(map: ModuleMap, progress: Record<string, "started" | "finished">) {
  return map.modules.map((m) => ({
    ...m,
    lessons: m.lessons.map((l) => ({ ...l, state: (l.lesson ? (progress[l.lesson] ?? "not started") : "coming") as LessonState })),
  }));
}
