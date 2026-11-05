// Beat runner for prepared lessons (M1 slice 4c). Pure state; the player hook does the effects.
//
// Pacing (behavior spec A5): at most one open question, held in `choices`. The learner's answers
// stay in this session only (no database, no network). Stale-event rule as elsewhere: every event
// carries the revision it was started under; a stop, a restart or a resume bumps the revision.

import type { MethodId, TryIt } from "@aili/schemas";

export interface Choice {
  id: string;
  label: string;
}

export interface FeedbackDef {
  about: string;
  correct_choice: string;
  correct: string;
  incorrect: string;
  unsure?: string;
}

export interface BeatDef {
  id: string;
  kind: "framing" | "explain" | "probe" | "commit" | "reveal" | "link" | "check";
  /** Each sentence with the stage actions tied to it (V1 slice 2): as it starts, or on their cue word. */
  narration: Array<{ id: string; text: string; actions?: Array<{ type: string; cue_word?: string; [k: string]: unknown }> }>;
  /** The beat's own: its choices, and the setup before a learner's Run. May be absent in raw JSON (the schema defaults it to []); treat absent as none. */
  actions?: Array<{ type: string; [k: string]: unknown }>;
  feedback?: FeedbackDef;
  explanation?: { title: string; body: string; assumptions: string[]; limits: string[] };
  /** The method selector's unit and method (V1 part 3): see Beat in @aili/schemas. */
  concepts?: string[];
  unit?: string;
  method?: MethodId;
  /** "Try it yourself" (V1 part 4): see Beat in @aili/schemas. */
  try_it?: TryIt;
  /** Played only for a unit's method and/or after a missed question (see Beat in @aili/schemas). */
  only_if?: { method?: { unit: string; method: MethodId }; missed?: string };
}

export type LessonStatus = "idle" | "playing" | "awaiting" | "stopped" | "done";

export interface LessonState {
  status: LessonStatus;
  beatIndex: number;
  rev: number;
  /** The one open question's choices, if any. */
  choices: Choice[] | null;
  /** Answers by beat ID (the probe's prediction, the check's answer). Session only. */
  answers: Record<string, string>;
  /** Feedback for an answer given on the current beat (e.g. the check), once chosen. */
  answerFeedback: string | null;
  /**
   * Stopped mid-sentence (V1 slice 3): the beat and the sentence it stopped on. The stage stands still
   * and Continue carries on from that sentence. Dropped (and the beat replayed instead) if the stage
   * changes meanwhile.
   */
  pause: { beatIndex: number; line: number } | null;
  /** The method each unit is taught by in this run, as the selector decided (V1 part 3). */
  methods: Record<string, MethodId>;
}

export type LessonEvent =
  | { type: "start" }
  | { type: "beatEnded"; rev: number; beatIndex: number }
  | { type: "choose"; rev: number; choice: string }
  /** `line`: the sentence it stopped on, when it stopped while speaking (a pause); otherwise the beat replays on Continue. */
  | { type: "stop"; line?: number }
  /** The stage changed while paused: the paused motion is let go, and Continue replays the beat. */
  | { type: "dropPause" }
  | { type: "resume" }
  /** The player has carried on from the pause: it is used up. */
  | { type: "resumed" }
  /** The selector decided a unit's method: the lesson plays that unit's beats for it from here. */
  | { type: "chooseMethod"; rev: number; unit: string; method: MethodId };

export const NOT_SURE = "not-sure";
export const initialLesson: LessonState = { status: "idle", beatIndex: 0, rev: 0, choices: null, answers: {}, answerFeedback: null, pause: null, methods: {} };

/** A unit's method in this run: the chosen one, or its first until one is chosen. */
const methodOf = (beats: readonly BeatDef[], unit: string, methods: Record<string, MethodId>) => methods[unit] ?? beats.find((x) => x.unit === unit)?.method;

/**
 * Whether beat `i` plays: its unit's method (if it has a unit), the method its only_if names, and,
 * for a second try, a missed question (answered wrong or "Not sure").
 */
export function plays(beats: readonly BeatDef[], i: number, methods: Record<string, MethodId>, answers: Record<string, string> = {}): boolean {
  const b = beats[i]!;
  if (b.unit && b.method !== methodOf(beats, b.unit, methods)) return false;
  const m = b.only_if?.method;
  if (m && methodOf(beats, m.unit, methods) !== m.method) return false;
  const q = b.only_if?.missed;
  if (q) {
    const answer = answers[q];
    const right = beats.find((x) => x.feedback?.about === q)?.feedback?.correct_choice;
    if (answer === undefined || answer === right) return false;
  }
  return true;
}

/** The next beat that plays after `i`, or -1 at the end. */
export function nextBeat(beats: readonly BeatDef[], i: number, methods: Record<string, MethodId>, answers: Record<string, string> = {}): number {
  for (let j = i + 1; j < beats.length; j++) if (plays(beats, j, methods, answers)) return j;
  return -1;
}

export const choicesOf = (beat: BeatDef): Choice[] | null =>
  ((beat.actions ?? []).find((a) => a.type === "show_choices")?.choices as Choice[] | undefined) ?? null;

/** Plain words for an answer: correct, "Not sure", or anything else. Never flattery, never "failure". */
export function feedbackText(fb: FeedbackDef, answer: string | undefined): string | null {
  if (!answer) return null;
  if (answer === fb.correct_choice) return fb.correct;
  if (answer === NOT_SURE) return fb.unsure ?? fb.incorrect;
  return fb.incorrect;
}

export function lessonReducer(beats: readonly BeatDef[], s: LessonState, e: LessonEvent): LessonState {
  switch (e.type) {
    case "start":
      return { status: "playing", beatIndex: 0, rev: s.rev + 1, choices: null, answers: {}, answerFeedback: null, pause: null, methods: {} };

    case "beatEnded": {
      if (e.rev !== s.rev || e.beatIndex !== s.beatIndex || s.status !== "playing") return s;
      const beat = beats[s.beatIndex]!;
      const choices = choicesOf(beat);
      if (choices) return { ...s, status: "awaiting", choices };
      const next = nextBeat(beats, s.beatIndex, s.methods, s.answers);
      if (next < 0) return { ...s, status: "done", pause: null };
      return { ...s, beatIndex: next, answerFeedback: null, pause: null };
    }

    case "choose": {
      if (e.rev !== s.rev || s.status !== "awaiting" || !s.choices?.some((c) => c.id === e.choice)) return s;
      const beat = beats[s.beatIndex]!;
      const answers = { ...s.answers, [beat.id]: e.choice };
      const own = beat.feedback?.about === beat.id ? feedbackText(beat.feedback, e.choice) : null;
      const next = nextBeat(beats, s.beatIndex, s.methods, answers);
      const last = next < 0;
      return {
        ...s,
        answers,
        choices: null,
        answerFeedback: own,
        status: last ? "done" : "playing",
        beatIndex: last ? s.beatIndex : next,
        rev: s.rev + 1, // the answer is new learner input: anything still queued is stale
        pause: null,
      };
    }

    case "stop":
      if (s.status !== "playing" && s.status !== "awaiting") return s;
      // Mid-sentence: a pause (the same revision, so the beat's motion is only frozen, not dropped).
      if (s.status === "playing" && e.line !== undefined) return { ...s, status: "stopped", choices: null, pause: { beatIndex: s.beatIndex, line: e.line } };
      return { ...s, status: "stopped", choices: null, rev: s.rev + 1, pause: null };

    case "dropPause":
      return s.pause ? { ...s, pause: null, rev: s.rev + 1 } : s;

    case "resume":
      if (s.status !== "stopped") return s;
      // From a pause: carry on from its sentence (same revision). Otherwise: replay the current beat.
      if (s.pause && s.pause.beatIndex === s.beatIndex) return { ...s, status: "playing" };
      return { ...s, status: "playing", rev: s.rev + 1, pause: null };

    case "resumed":
      return s.pause ? { ...s, pause: null } : s;

    case "chooseMethod": {
      if (e.rev !== s.rev || s.status !== "playing" || s.methods[e.unit]) return s;
      const methods = { ...s.methods, [e.unit]: e.method };
      // On the unit's first beat: if that beat is not the chosen method's, go to the chosen method's first.
      if (plays(beats, s.beatIndex, methods)) return { ...s, methods };
      const first = beats.findIndex((b) => b.unit === e.unit && b.method === e.method);
      return first < 0 ? s : { ...s, methods, beatIndex: first, rev: s.rev + 1 };
    }
  }
}

/** The text panel follows the lesson: the latest explanation at or before the current beat. */
export function explanationAt(beats: readonly BeatDef[], beatIndex: number) {
  for (let i = beatIndex; i >= 0; i--) if (beats[i]?.explanation) return beats[i]!.explanation!;
  return null;
}

/** Narration with {{placeholders}} filled from solver results. Unknown names stay visible as an error marker. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g, (_, name: string) => values[name] ?? `[missing ${name}]`);
}
