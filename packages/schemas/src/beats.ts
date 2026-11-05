import { z } from "zod";
import { ConceptId } from "./base";
import { MethodId } from "./methodId";
import { KebabId } from "./scene";

// Scripted beats (prepared demo, not live AI) and the validated actions they are made of.
// Mirrors the director contract's shape (architecture §5): narration + actions + a prompt.

const ChoiceId = KebabId;

/**
 * The word of its sentence an action waits for (V1 stage director, slice 2): it happens as that word is
 * spoken, or when the sentence ends if the voice never gets there. Without it, as the sentence starts.
 */
export const CueWord = z.string().min(1).max(40).regex(/^[\p{L}\p{N}'’-]+$/u, "one word, no spaces");
const cue = { cue_word: CueWord.optional() };

const STAGE_ACTIONS = [
  /**
   * "dissolve" (V1 slice 5): the stage fades from one scene into the next with the mapping between their
   * parts shown; only where the scene on stage has a handover to it that maps parts. Default: a cut.
   */
  z.object({ type: z.literal("select_scene"), scene: KebabId, transition: z.enum(["cut", "dissolve"]).optional(), ...cue }).strict(),
  z.object({ type: z.literal("highlight_part"), part: KebabId, ...cue }).strict(),
  z.object({ type: z.literal("set_parameter"), param: z.string().min(1), value: z.number(), ...cue }).strict(),
  z.object({ type: z.literal("play_animation"), animation: KebabId, ...cue }).strict(),
  /** A named camera shot from the scene's manifest (V1 stage director): never a free camera position. */
  z.object({ type: z.literal("camera_shot"), shot: KebabId, ...cue }).strict(),
  /** Back to the scene that was on stage before this one, exactly as it was left (V1 slice 4). */
  z.object({ type: z.literal("return_scene"), ...cue }).strict(),
  /** A named overlay from the scene's manifest; overlays clear when the scene changes. */
  z.object({ type: z.literal("show_overlay"), overlay: KebabId, ...cue }).strict(),
  z
    .object({
      type: z.literal("show_choices"),
      choices: z.array(z.object({ id: ChoiceId, label: z.string().min(1) }).strict()).min(2).max(4),
    })
    .strict(),
] as const;

/** The drone altitude scene's actions (Oct 21 2026): a preset by ID (its values are the manifest's), and a run. */
const DRONE_ACTIONS = [
  z.object({ type: z.literal("apply_preset"), preset: KebabId, ...cue }).strict(),
  /**
   * Run the scene's simulation. "learner": the lesson waits for the learner's Run press. "hover": start
   * at the target with the I term already holding the weight (needs Ki > 0), else at rest on the ground.
   * A live turn may only run it itself, from the ground (the validator checks).
   */
  z.object({ type: z.literal("run_simulation"), by: z.enum(["learner", "aili"]), start: z.enum(["ground", "hover"]).default("ground"), ...cue }).strict(),
] as const;

/** The actions a live turn (the director) may send (the drone's since step 4 session 2, 23 Oct 2026). */
export const DirectorAction = z.discriminatedUnion("type", [...STAGE_ACTIONS, ...DRONE_ACTIONS]);
export type DirectorAction = z.infer<typeof DirectorAction>;

/** The actions a prepared beat may use: the same set. */
export const Action = DirectorAction;
export type Action = z.infer<typeof Action>;

export const Narration = z.object({ id: KebabId, text: z.string().min(1) }).strict();

/**
 * A prepared sentence and the stage actions tied to it (V1 slice 2): they happen as it starts, or on
 * their cue word. The beat's own actions are only its choices and, on a beat that waits for the
 * learner's Run, the setup before it (nothing has been said yet then).
 */
export const BeatLine = Narration.extend({ actions: z.array(Action).default([]) }).strict();

/** Every choice list offers this, so nobody has to guess. */
export const NOT_SURE = "not-sure";

/**
 * Plain-words comparison of the learner's answer with the result (behavior spec A4: explain why).
 * Never flattery, never "failure": `incorrect` explains the mechanism; `unsure` is for "Not sure".
 */
export const Feedback = z
  .object({
    about: KebabId,
    correct_choice: ChoiceId,
    correct: z.string().min(1),
    incorrect: z.string().min(1),
    unsure: z.string().min(1).optional(),
  })
  .strict();

/** Text-panel content kept in step with the captions. */
export const Explanation = z
  .object({ title: z.string().min(1), body: z.string().min(1), assumptions: z.array(z.string().min(1)).default([]), limits: z.array(z.string().min(1)).default([]) })
  .strict();

const Range = z.object({ min: z.number().optional(), max: z.number().optional() }).strict();
export const TryIt = z
  .object({
    hint: z.string().min(1),
    settings: z.record(z.string().min(1), Range).default({}),
    /** Results of a run the learner presses (absent: settings alone, no run needed). */
    result: z.object({ final_error_m: Range.optional(), overshoot_m: Range.optional() }).strict().optional(),
  })
  .strict();
export type TryIt = z.infer<typeof TryIt>;

/** "explain": a short concept explanation, e.g. before a true beginner's first probe (spec A1a). */
export const BeatKind = z.enum(["framing", "explain", "probe", "commit", "reveal", "link", "check"]);

/** The behavior spec's move names (A3). Each beat says which move it is. */
export const Move = z.enum(["probe", "explain", "challenge", "demand_evidence", "debate", "assign", "teach_back", "review", "answer", "hold"]);

/** Which moves each beat kind may be. Framing explains the setup, not the concept. */
export const MOVES_FOR_KIND: Record<z.infer<typeof BeatKind>, Array<z.infer<typeof Move>>> = {
  framing: ["explain"],
  explain: ["explain"],
  probe: ["probe"],
  commit: ["probe"], // the learner's half of the probe exchange
  reveal: ["explain"],
  link: ["explain"],
  check: ["probe", "teach_back", "challenge"],
};

export const Beat = z
  .object({
    id: KebabId,
    kind: BeatKind,
    move: Move,
    /** The concepts the beat is about; an explain beat must name at least one. */
    concepts: z.array(ConceptId).default([]),
    narration: z.array(BeatLine).min(1),
    actions: z.array(Action).default([]),
    feedback: Feedback.optional(),
    explanation: Explanation.optional(),
    /**
     * The method selector (V1 part 3): a unit is the run of beats that teaches one idea one way; beats
     * of the same unit with another method are an alternative the runner plays instead when the
     * selector chooses that method. Absent: the beat is played as it is.
     */
    unit: KebabId.optional(),
    method: MethodId.optional(),
    /**
     * "Try it yourself" (V1 part 4): after its narration the beat hands the stage to the learner and
     * waits until their own experiment meets the criterion: settings in ranges and, for a run, results
     * in ranges (from the solver). The hint says what to do, in words (no numbers).
     */
    try_it: TryIt.optional(),
    /**
     * Played only when these hold (V1 part 3): a unit was taught by a given method, and/or the learner
     * missed a given question (a wrong answer or "Not sure"). A second try for a learner still unsure.
     */
    only_if: z
      .object({ method: z.object({ unit: KebabId, method: MethodId }).strict().optional(), missed: KebabId.optional() })
      .strict()
      .refine((o) => o.method || o.missed, "only_if names a method, a missed question, or both")
      .optional(),
  })
  .strict();
export type Beat = z.infer<typeof Beat>;

export const BeatScript = z
  .object({ id: KebabId, title: z.string().min(1), prepared: z.literal(true), beats: z.array(Beat).min(1) })
  .strict();
export type BeatScript = z.infer<typeof BeatScript>;
