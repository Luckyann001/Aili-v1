import { nextReview, type ReviewItem } from "@aili/engine";
import { browserClient } from "./supabase";

// The learner's progress in their account (V1 part 5): lessons started and finished, the spaced-review
// schedule after each answer, and the quizzes before and after a lesson. Each is a no-op when nobody is
// signed in; row-level security lets a learner write only their own rows.

async function signedIn() {
  const db = browserClient();
  if (!db) return null;
  const { data } = await db.auth.getUser();
  return data.user ? db : null;
}

const today = () => new Date().toISOString().slice(0, 10);

/** A lesson started (never moves a finished lesson back) or finished. */
export async function markLesson(lesson: string, status: "started" | "finished") {
  const db = await signedIn();
  if (!db) return;
  if (status === "finished") await db.from("lesson_progress").upsert({ lesson, status, finished_at: new Date().toISOString() }, { onConflict: "user_id,lesson" });
  else await db.from("lesson_progress").upsert({ lesson, status }, { onConflict: "user_id,lesson", ignoreDuplicates: true });
}

/** After an answer: when the concept comes back for review (right doubles the interval, wrong is tomorrow). */
export async function scheduleReview(concept: string, right: boolean) {
  const db = await signedIn();
  if (!db) return;
  const { data } = await db.from("review_items").select("concept, due_on, interval_days").eq("concept", concept).maybeSingle();
  const next = nextReview((data as ReviewItem | null) ?? null, concept, right, today());
  await db.from("review_items").upsert(next, { onConflict: "user_id,concept" });
}

export interface QuizAttempt {
  phase: "before" | "after";
  correct: number;
  total: number;
  answers: Record<string, string>;
}

/** The learner's quiz attempts for a lesson (latest of each phase), or null when not signed in. */
export async function quizAttempts(lesson: string): Promise<Partial<Record<"before" | "after", QuizAttempt>> | null> {
  const db = await signedIn();
  if (!db) return null;
  const { data, error } = await db.from("quiz_attempts").select("phase, correct, total, answers, at").eq("lesson", lesson).order("at");
  if (error) return null;
  const out: Partial<Record<"before" | "after", QuizAttempt>> = {};
  for (const r of (data ?? []) as Array<QuizAttempt & { at: string }>) out[r.phase] = r;
  return out;
}

export async function saveQuiz(lesson: string, a: QuizAttempt) {
  const db = await signedIn();
  if (!db) return false;
  const { error } = await db.from("quiz_attempts").insert({ lesson, ...a });
  return !error;
}
