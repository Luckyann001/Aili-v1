import { z } from "zod";
import { ConceptId } from "./base";
import { BeatKind, Move } from "./beats";
import { KebabId } from "./scene";

// The method selector (V1 part 3, docs/aili-vision.md "How Aili teaches"): teaching methods chosen
// from evidence of how the learner is doing, never from a declared "learning style". The evidence
// keeps apart what the learner SAID, what was OBSERVED and what Aili INFERRED (CLAUDE.md learner
// memory), so a learner can inspect, correct and delete each kind.

/** The six V1 templates (more come after the first beta). */
export const MethodId = z.enum(["worked-example", "predict-observe-explain", "analogy", "self-explanation", "error-analysis", "retrieval-teach-back"]);
export type MethodId = z.infer<typeof MethodId>;

const IsoTime = z.string().datetime({ offset: true });

/** Observed: an answer the learner gave, and how. */
export const Attempt = z
  .object({
    source: z.literal("observed"),
    at: IsoTime,
    concept: ConceptId,
    /** prediction (before a run), check, transfer (a new case), teach_back. */
    kind: z.enum(["prediction", "check", "transfer", "teach_back"]),
    /** null: "Not sure". */
    correct: z.boolean().nullable(),
    /** A named misconception the wrong answer showed (from the concept's misconceptions), if any. */
    misconception: z.string().min(1).optional(),
    ms_to_answer: z.number().int().nonnegative(),
    hints: z.number().int().nonnegative().default(0),
    /** The method being used when the answer came. */
    method: MethodId.optional(),
    /** The learning session (a visit), for "separate sessions". */
    session: z.string().min(1),
  })
  .strict();
export type Attempt = z.infer<typeof Attempt>;

/** Said: what the learner told Aili in their own words or chips. */
export const Said = z
  .object({
    source: z.literal("said"),
    at: IsoTime,
    goal: z.enum(["exam", "build", "curiosity"]).optional(),
    level: z.enum(["beginner", "some_knowledge", "experienced"]).optional(),
    /** Their confidence in an answer, when asked. */
    confidence: z.object({ concept: ConceptId, level: z.enum(["low", "medium", "high"]) }).strict().optional(),
    frustrated: z.boolean().optional(),
  })
  .strict();
export type Said = z.infer<typeof Said>;

/** Inferred: what Aili concluded, always open to correction (e.g. whether a method helped). */
export const Inferred = z
  .object({
    source: z.literal("inferred"),
    at: IsoTime,
    concept: ConceptId,
    method: MethodId,
    helped: z.boolean(),
    why: z.string().min(1),
  })
  .strict();
export type Inferred = z.infer<typeof Inferred>;

export const LearnerEvidence = z
  .object({
    observed: z.array(Attempt).default([]),
    said: z.array(Said).default([]),
    inferred: z.array(Inferred).default([]),
    /** When each learning session began (for "returning after days"). */
    sessions: z.array(z.object({ id: z.string().min(1), started: IsoTime }).strict()).default([]),
  })
  .strict();
export type LearnerEvidence = z.infer<typeof LearnerEvidence>;

/** What a template's step needs from the stage or the library. */
export const StepNeed = z.enum(["scene", "run", "analogy", "choices", "guide", "worked-solution", "flawed-solution", "new-case"]);

export const MethodStep = z
  .object({
    id: KebabId,
    kind: BeatKind,
    move: Move,
    /** What the step does, for the lesson author (not spoken). */
    purpose: z.string().min(1),
    needs: z.array(StepNeed).default([]),
  })
  .strict();

export const MethodTemplate = z
  .object({
    id: MethodId,
    title: z.string().min(1),
    /** When the selector uses it, in plain words (mirrors the rule). */
    when: z.string().min(1),
    /** The research idea it rests on, in plain words. */
    basis: z.string().min(1),
    steps: z.array(MethodStep).min(2),
  })
  .strict();
export type MethodTemplate = z.infer<typeof MethodTemplate>;
