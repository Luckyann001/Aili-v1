import { selectMethod } from "@aili/engine";
import { LearnerEvidence, type Attempt, type MethodId } from "@aili/schemas";
import { readLocal, writeLocal } from "@/voice/localValue";
import type { BeatDef } from "./runner";

// The method selector in the prepared lessons (V1 part 3). On this device until accounts exist
// (platform basics): the learner's evidence (what they answered, how fast, in which visit) and every
// decision the selector made (method, rule, reason, what was played, and the outcome). Both are kept
// in localStorage, apart, so a learner can later inspect, correct and delete each.

export const EVIDENCE_KEY = "aili.learner.evidence";
export const DECISIONS_KEY = "aili.learner.methods";

/**
 * Where new records also go (V1 part 5): the database when a learner is signed in (learnerSync.ts sets
 * it); nowhere otherwise. Local storage stays the lesson's quick working copy either way.
 */
export interface LearnerSink {
  session(id: string, started: string): void;
  evidence(a: Attempt): void;
  decision(d: Decision): void;
  outcome(d: Decision): void;
}
let sink: LearnerSink | null = null;
export const setLearnerSink = (s: LearnerSink | null) => void (sink = s);

export interface Decision {
  at: string;
  lesson: string;
  unit: string;
  concept: string;
  /** What the selector chose. */
  method: MethodId;
  rule: string;
  why: string;
  /** What the lesson played: the chosen method if it has beats for it, else its own default. */
  played: MethodId;
  /** How the learner did in the unit afterwards (null until they answer). */
  outcome: "correct" | "incorrect" | "unsure" | null;
}

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(readLocal(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
};

export function loadEvidence(): LearnerEvidence {
  const p = LearnerEvidence.safeParse(read(EVIDENCE_KEY, {}));
  return p.success ? p.data : LearnerEvidence.parse({});
}
const saveEvidence = (e: LearnerEvidence) => writeLocal(EVIDENCE_KEY, JSON.stringify(e));
export const loadDecisions = (): Decision[] => read<Decision[]>(DECISIONS_KEY, []);
/** Whose records the device's copy is: absent for a signed-out device's own, else the account's ID. */
export const ACCOUNT_KEY = "aili.learner.account";
export const localCopyOwner = () => readLocal(ACCOUNT_KEY);
/** Replaces the device's copy (with an account's records, or with nothing). */
export function replaceLocalLearnerData(evidence: LearnerEvidence | null, decisions: Decision[] | null, owner: string | null) {
  writeLocal(EVIDENCE_KEY, evidence ? JSON.stringify(evidence) : null);
  writeLocal(DECISIONS_KEY, decisions ? JSON.stringify(decisions) : null);
  writeLocal(ACCOUNT_KEY, owner);
}
const saveDecisions = (d: Decision[]) => writeLocal(DECISIONS_KEY, JSON.stringify(d));

/** This visit: one learning session (for "separate sessions" and "returning after days"). */
const SESSION = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `v-${Date.now().toString(36)}`;
export const visit = () => SESSION;

export function startVisit(now = new Date().toISOString()) {
  const e = loadEvidence();
  if (e.sessions.some((s) => s.id === SESSION)) return;
  saveEvidence({ ...e, sessions: [...e.sessions, { id: SESSION, started: now }] });
  sink?.session(SESSION, now);
}

/** The methods a unit offers (its first beat's method is its default). */
export function unitMethods(beats: readonly BeatDef[], unit: string): MethodId[] {
  const out: MethodId[] = [];
  for (const b of beats) if (b.unit === unit && b.method && !out.includes(b.method)) out.push(b.method);
  return out;
}

/** The idea a unit teaches: its first beat that names one, else the lesson's first. */
export function unitConcept(beats: readonly BeatDef[], unit: string): string {
  return beats.find((b) => b.unit === unit && b.concepts?.length)?.concepts?.[0] ?? beats.find((b) => b.concepts?.length)?.concepts?.[0] ?? "unknown";
}

/** The selector's decision for a unit, recorded; returns the method the lesson will play. */
export function decide(lesson: string, beats: readonly BeatDef[], unit: string, now = new Date().toISOString()): Decision {
  const concept = unitConcept(beats, unit);
  const c = selectMethod(loadEvidence(), concept, now, SESSION);
  const offered = unitMethods(beats, unit);
  const d: Decision = { at: now, lesson, unit, concept, method: c.method, rule: c.rule, why: c.why, played: offered.includes(c.method) ? c.method : offered[0]!, outcome: null };
  saveDecisions([...loadDecisions(), d]);
  sink?.decision(d);
  return d;
}

/** An answer to a beat's choices: kept as evidence, and as the outcome of its unit's latest decision. */
export function recordAnswer(lesson: string, beats: readonly BeatDef[], beat: BeatDef, choice: string, msToAnswer: number, now = new Date().toISOString()) {
  const fb = beats.find((b) => b.feedback?.about === beat.id)?.feedback;
  const correct = choice === "not-sure" ? null : fb ? choice === fb.correct_choice : null;
  const concept = beat.unit ? unitConcept(beats, beat.unit) : (beat.concepts?.[0] ?? unitConcept(beats, ""));
  const attempt: Attempt = { source: "observed", at: now, concept, kind: beat.kind === "probe" ? "prediction" : "check", correct, ms_to_answer: Math.max(0, Math.round(msToAnswer)), hints: 0, session: SESSION, ...(beat.method ? { method: beat.method } : {}) };
  const e = loadEvidence();
  saveEvidence({ ...e, observed: [...e.observed, attempt] });
  sink?.evidence(attempt);
  if (!beat.unit) return;
  const all = loadDecisions();
  const i = all.findLastIndex((d) => d.lesson === lesson && d.unit === beat.unit);
  if (i >= 0) {
    all[i] = { ...all[i]!, outcome: correct === null ? "unsure" : correct ? "correct" : "incorrect" };
    saveDecisions(all);
    sink?.outcome(all[i]!);
  }
}
