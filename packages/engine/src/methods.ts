import { MethodTemplate, MOVES_FOR_KIND, type Attempt, type LearnerEvidence, type MethodId, type TeachingState } from "@aili/schemas";

// The method selector (V1 part 3, docs/aili-vision.md): which teaching method to use next for a
// concept, from evidence of how the learner is doing, never a declared learning style. Simple rules
// first, in order; each decision names its rule and says why in plain words (inspectable, and
// testable). A pure function: the caller passes the evidence and the time.

export const ALL_METHODS: readonly MethodId[] = ["worked-example", "predict-observe-explain", "analogy", "self-explanation", "error-analysis", "retrieval-teach-back"];

/** Validates the templates: each of the six once, moves that fit their kinds, pacing, a checkpoint. */
export function validateTemplates(raw: unknown): { templates: MethodTemplate[]; errors: string[] } {
  const list = (raw as { templates?: unknown[] } | null)?.templates;
  if (!Array.isArray(list)) return { templates: [], errors: ["templates: expected a list"] };
  const errors: string[] = [];
  const templates: MethodTemplate[] = [];
  for (const [i, t] of list.entries()) {
    const p = MethodTemplate.safeParse(t);
    if (!p.success) {
      errors.push(...p.error.issues.map((x) => `templates[${i}].${x.path.join(".")}: ${x.message}`));
      continue;
    }
    templates.push(p.data);
  }
  for (const id of ALL_METHODS) {
    const n = templates.filter((t) => t.id === id).length;
    if (n !== 1) errors.push(`${id}: ${n === 0 ? "missing" : "listed more than once"}`);
  }
  for (const t of templates) {
    const at = t.id;
    const ids = t.steps.map((s) => s.id);
    if (new Set(ids).size !== ids.length) errors.push(`${at}: duplicate step IDs`);
    let questionOpen = false;
    t.steps.forEach((s, i) => {
      if (!MOVES_FOR_KIND[s.kind].includes(s.move)) errors.push(`${at}.${s.id}: move "${s.move}" does not fit a ${s.kind} step`);
      if (s.kind === "commit" && t.steps[i - 1]?.kind !== "probe") errors.push(`${at}.${s.id}: a commit step follows a probe`);
      // Behavior spec A5: never two questions in a row without giving something back.
      const asks = s.kind === "probe" || s.kind === "check";
      if (asks && questionOpen) errors.push(`${at}.${s.id}: a second question before anything was given back`);
      if (asks) questionOpen = true;
      if (s.kind === "explain" || s.kind === "reveal" || s.kind === "link") questionOpen = false;
    });
    if (!t.steps.some((s) => s.kind === "check")) errors.push(`${at}: no checkpoint (every method ends in a check of understanding)`);
  }
  return { templates, errors };
}

export interface MethodChoice {
  method: MethodId;
  /** The next question is a transfer challenge (a new case), not more of the same. */
  transfer: boolean;
  /** Which rule decided it. */
  rule: "returning" | "two-wrong" | "same-mistake" | "beginner" | "maybe-guessing" | "fast-correct" | "confused" | "default";
  /** In plain words, for the learner's view of their record and for tests. */
  why: string;
}

/** Days between two times, rounded down. */
const daysBetween = (a: string, b: string) => Math.floor((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** An answer quicker than this, correct, without hints, counts as fast (an interaction rate, not a test score). */
export const FAST_MS = 8000;
export const RETURN_AFTER_DAYS = 2;
/** The order to switch to when a method has not helped (two wrong answers on one idea). */
const SWITCH_ORDER: readonly MethodId[] = ["predict-observe-explain", "analogy", "worked-example", "error-analysis", "self-explanation"];

export function selectMethod(e: LearnerEvidence, concept: string, now: string, session: string): MethodChoice {
  const mine = e.observed.filter((a) => a.concept === concept).sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const last = mine.at(-1);
  const level = [...e.said].reverse().find((s) => s.level)?.level;
  const frustrated = [...e.said].reverse().find((s) => s.frustrated !== undefined)?.frustrated === true;

  // 1. Returning after days: recall first (retrieval practice, then teach-back).
  const earlier = mine.filter((a) => a.session !== session);
  if (earlier.length && mine.every((a) => a.session !== session) && daysBetween(earlier.at(-1)!.at, now) >= RETURN_AFTER_DAYS)
    return { method: "retrieval-teach-back", transfer: false, rule: "returning", why: `Back after ${daysBetween(earlier.at(-1)!.at, now)} days: recall first, then teach it back.` };

  // 2. The same mistake twice: look at it directly.
  const wrong = mine.filter((a) => a.correct === false);
  const repeated = wrong.map((a) => a.misconception).find((m, i, all) => m && all.indexOf(m) !== i);
  if (repeated) return { method: "error-analysis", transfer: false, rule: "same-mistake", why: `The same mistake twice ("${repeated}"): find it in a worked solution.` };

  // 3. Two wrong answers in a row on this idea: the method is not working; switch.
  const lastTwo = mine.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((a) => a.correct === false)) {
    const used = lastTwo.at(-1)!.method;
    const next = SWITCH_ORDER.find((m) => m !== used && !(e.inferred.some((x) => x.concept === concept && x.method === m && !x.helped))) ?? "worked-example";
    return { method: next, transfer: false, rule: "two-wrong", why: `Two wrong answers in a row${used ? ` with ${used}` : ""}: try ${next} instead.` };
  }

  // 4. Confused or frustrated (said so): something concrete first.
  if (frustrated) return { method: "analogy", transfer: false, rule: "confused", why: "Said it's frustrating: a familiar picture first." };

  // 5. A true beginner (who said so) with nothing on this idea yet: a worked example before any prediction.
  // An unstated level is not "beginner": the professor may still ask (the level question is a probe).
  if (!mine.length && level === "beginner") return { method: "worked-example", transfer: false, rule: "beginner", why: "New to this, and said so: a solved example first." };

  // 6. Correct but maybe a guess (low confidence, or "Not sure" before): explain why it works.
  const confidence = [...e.said].reverse().find((s) => s.confidence?.concept === concept)?.confidence?.level;
  if (last?.correct === true && (confidence === "low" || mine.some((a) => a.correct === null)))
    return { method: "self-explanation", transfer: false, rule: "maybe-guessing", why: "Right, but maybe a guess: say why it works." };

  // 7. Fast and correct, twice: a transfer challenge on a new case.
  const fast = (a: Attempt) => a.correct === true && a.hints === 0 && a.ms_to_answer < FAST_MS;
  if (lastTwo.length === 2 && lastTwo.every(fast)) return { method: "predict-observe-explain", transfer: true, rule: "fast-correct", why: "Fast and right twice: a new case." };

  // 8. Otherwise, with some basis to guess from: predict, observe, explain.
  return { method: "predict-observe-explain", transfer: false, rule: "default", why: "Some basis to predict from: predict, run it, explain." };
}

/** Mastery (Lucky, Nov 2 2026): two correct transfer answers on the concept, in separate sessions. */
export function mastered(e: LearnerEvidence, concept: string): boolean {
  const sessions = new Set(e.observed.filter((a) => a.concept === concept && a.kind === "transfer" && a.correct === true).map((a) => a.session));
  return sessions.size >= 2;
}

/**
 * The moves each method allows a live turn (V1 part 3). Answer and hold are always allowed (a direct
 * question, a learner who wants to stop), and a safety turn is never held back by the method.
 */
export const METHOD_MOVES: Record<MethodId, readonly string[]> = {
  "worked-example": ["explain", "review", "assign", "answer", "hold"],
  "predict-observe-explain": ["probe", "explain", "challenge", "demand_evidence", "debate", "review", "assign", "teach_back", "answer", "hold"],
  analogy: ["explain", "probe", "review", "assign", "answer", "hold"],
  "self-explanation": ["teach_back", "probe", "explain", "review", "answer", "hold"],
  "error-analysis": ["explain", "probe", "challenge", "review", "answer", "hold"],
  "retrieval-teach-back": ["probe", "teach_back", "review", "explain", "answer", "hold"],
};

/** An error when a live turn's move does not fit the method chosen for it; none for a safety turn. */
export function methodMoveError(move: string, method: MethodId, safety: boolean): string | null {
  if (safety || METHOD_MOVES[method].includes(move)) return null;
  return `move "${move}" does not fit the teaching method chosen for this turn, ${method} (allowed: ${METHOD_MOVES[method].join(", ")})`;
}

/**
 * The live session's evidence (observed only, from the server's teaching state): each prediction that
 * has an outcome is an answer; the learner's stated level is what they said. No timings yet.
 */
export function evidenceFromTeaching(t: TeachingState, level: string, session: string, now: string): LearnerEvidence {
  const observed: Attempt[] = t.predictions
    .filter((p) => p.outcome)
    .map((p) => ({ source: "observed", at: now, concept: p.concept, kind: "prediction", correct: p.outcome === "as_predicted" ? true : p.outcome === "not_as_predicted" ? false : null, ms_to_answer: 60_000, hints: 0, session }));
  const said = level === "true_beginner" ? [{ source: "said" as const, at: now, level: "beginner" as const }] : level === "some_knowledge" ? [{ source: "said" as const, at: now, level: "some_knowledge" as const }] : [];
  return { observed, said, inferred: [], sessions: [{ id: session, started: now }] };
}

/** The log's open outcomes, from predictions that have resolved since (correct, incorrect, unsure). */
export function logOutcomes(log: NonNullable<TeachingState["method_log"]>, t: TeachingState): NonNullable<TeachingState["method_log"]> {
  return log.map((d) => {
    if (d.outcome) return d;
    const p = [...t.predictions].reverse().find((x) => x.concept === d.concept && x.turn >= d.turn && x.outcome);
    return p ? { ...d, outcome: p.outcome === "as_predicted" ? "correct" : p.outcome === "not_as_predicted" ? "incorrect" : "unsure" } : d;
  });
}
