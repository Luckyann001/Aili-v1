import { z } from "zod";
import { ConceptId, Fidelity, ReviewStatus, reviewRules } from "./base";

// Scene registry (architecture §4, visuals §1–2). Scenes are JSON files in git; every field is
// declared and unknown fields are rejected. The AI never publishes: a scene that is "reviewed" or
// "published" must name the human reviewer and the date. Files written by the AI stay "draft".

export const KebabId = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, "IDs are lowercase kebab-case, e.g. lever-analogy");
export const Level = z.enum(["L1", "L2", "L3"]);
/** Where the visual came from (visuals doc §1–2). */
export const Provenance = z.enum(["authored", "commissioned", "open_licensed", "ai_composed", "ai_generated"]);

export const ScenePart = z.object({ id: KebabId, name: z.string().min(1) }).strict();

/** Each setting unit and the suffix its ID must end with (newton-metres: `_nm`). */
export const PARAM_UNIT_SUFFIX = {
  m: "_m",
  kg: "_kg",
  deg: "_deg",
  "N·m": "_nm",
  // The drone altitude scene (Oct 21 2026): controller gains, a push, and times.
  N: "_n",
  "N/m": "_n_per_m",
  "N/(m·s)": "_n_per_m_s",
  "N·s/m": "_n_s_per_m",
  s: "_s",
} as const;
const PARAM_UNITS = Object.keys(PARAM_UNIT_SUFFIX) as [keyof typeof PARAM_UNIT_SUFFIX, ...Array<keyof typeof PARAM_UNIT_SUFFIX>];

/** A setting a scene allows, with unit and bounds. The unit is part of the ID (arm_length_m). */
export const SceneParam = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*_(m|kg|deg|nm|n|s)$/, "setting IDs end with their unit: _m, _kg, _deg, _nm, _n, _n_per_m, _n_per_m_s, _n_s_per_m or _s"),
    label: z.string().min(1),
    unit: z.enum(PARAM_UNITS),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
    default: z.number().optional(),
    /**
     * The learner enters this value from their own datasheet (a servo's rated torque): it has no
     * default, so no number is ever presented as a real product's spec, and Aili may not set it.
     */
    learner_supplied: z.literal(true).optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (!(p.min < p.max)) ctx.addIssue({ code: "custom", message: `${p.id}: min must be below max` });
    if (p.learner_supplied && p.default !== undefined) ctx.addIssue({ code: "custom", message: `${p.id}: a learner-supplied setting has no default` });
    if (!p.learner_supplied && p.default === undefined) ctx.addIssue({ code: "custom", message: `${p.id}: a default is required` });
    if (p.default !== undefined && (p.default < p.min || p.default > p.max)) ctx.addIssue({ code: "custom", message: `${p.id}: default ${p.default} is outside ${p.min}–${p.max}` });
    if (!p.id.endsWith(PARAM_UNIT_SUFFIX[p.unit])) ctx.addIssue({ code: "custom", message: `${p.id}: unit "${p.unit}" does not match the ID` });
  });

/**
 * Every motion on stage is labelled (V1 stage director, Nov 2 2026): "simulated" when the solver drives
 * it (real numbers), "illustrative" when it is a scripted animation for the eye.
 */
export const Motion = z.enum(["simulated", "illustrative"]);
export type Motion = z.infer<typeof Motion>;

export const SceneAnimation = z
  .object({
    id: KebabId,
    description: z.string().min(1),
    motion: Motion,
    /** Plays on the scene's 3D asset (explode, open, assemble): offered to the professor only when that asset is published. */
    uses_asset: z.literal(true).optional(),
    /**
     * What the animation leaves on stage, declared by a person: a setting taken to its minimum or maximum.
     * The shared stage function applies it too, so the page and the server agree after it plays.
     */
    sets: z.array(z.object({ param: z.string().min(1), to: z.enum(["min", "max"]) }).strict()).default([]),
  })
  .strict();

/**
 * A human-written handover to another scene (slice B, 16 Oct 2026): when a turn selects `to` while
 * this scene is on stage, these settings carry across (same units, clamped into the target's bounds)
 * and a selected part becomes its counterpart. The model only selects the scene; it never supplies
 * the values. Masses never carry.
 */
export const SceneHandover = z
  .object({
    to: KebabId,
    /** Settings that carry across; may be none for a handover that only maps parts (for a dissolve). */
    settings: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) }).strict()).default([]),
    parts: z.array(z.object({ from: KebabId, to: KebabId }).strict()).default([]),
  })
  .strict();

/**
 * Who reviewed an item, when, and in what role. "founder": the founder's review for the demo, a
 * documented exception to the expert-review rule (CLAUDE.md); shown as "reviewed by the founder, not an
 * expert reviewer". "expert": a domain expert. Absent role: an expert review, as before.
 */
export const ReviewRole = z.enum(["founder", "expert"]);
export const Review = z.object({ by: z.string().min(2), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), role: ReviewRole.optional() }).strict();

/**
 * A named set of settings (drone altitude scene, Oct 21 2026): "P only", "P + D". A beat or a turn names
 * the preset; the values are written here by a person, never sent by the model.
 */
export const ScenePreset = z
  .object({ id: KebabId, label: z.string().min(1), values: z.record(z.string().min(1), z.number()) })
  .strict()
  .refine((p) => Object.keys(p.values).length > 0, "a preset sets at least one setting");

/**
 * A named camera shot (V1 stage director): the professor may call it by name; the page frames the listed
 * parts from the given direction. Never a free camera position from the model.
 */
export const CameraShot = z
  .object({
    id: KebabId,
    description: z.string().min(1),
    /** The parts to frame (this scene's own part IDs). */
    frame: z.array(z.string().min(1)).min(1),
    view: z.enum(["front", "side", "top", "three-quarter"]),
  })
  .strict();

/** A named overlay on the stage (a bracket, a ring, a label group), optionally pinned to parts. */
export const SceneOverlay = z
  .object({
    id: KebabId,
    description: z.string().min(1),
    anchors: z.array(z.string().min(1)).default([]),
  })
  .strict();

/**
 * A setting the learner may change by voice or typing (V1 part 4, learner experiments), with the names
 * people say for it. A switch turns a gain off (0) or on (its value in the named preset); a nudge moves
 * the setting by a step ("make it heavier"). The setting's own bounds and step always apply.
 */
export const LearnerControl = z
  .object({
    param: z.string().min(1),
    /** Spoken or typed names, lowercase ("kp", "p gain"). */
    names: z.array(z.string().min(1).regex(/^[a-z0-9 ]+$/, "lowercase words")).min(1),
    switch: z.object({ names: z.array(z.string().min(1).regex(/^[a-z0-9 ]+$/)).min(1), on_preset: KebabId }).strict().optional(),
    nudge: z.object({ more: z.array(z.string().min(1)).min(1), less: z.array(z.string().min(1)).min(1), by: z.number().positive() }).strict().optional(),
  })
  .strict();
export type LearnerControl = z.infer<typeof LearnerControl>;

/** A 3D asset's ID (asset manifests live in the capability registry). */
export const AssetId = z.string().regex(/^asset\.[a-z0-9]+(-[a-z0-9]+)*$/, "IDs look like asset.some-name");

export const SceneManifest = z
  .object({
    id: KebabId,
    title: z.string().min(1),
    teaches: z.array(ConceptId).min(1),
    level: Level,
    fidelity: Fidelity,
    version: z.string().regex(/^\d+\.\d+\.\d+$/, "version is semver, e.g. 0.1.0"),
    review_status: ReviewStatus,
    provenance: Provenance,
    review: Review.optional(),
    /** Touching this scene needs the learner's explicit acknowledgement (see ConceptSeed.safety_critical). */
    safety_critical: z.boolean().default(false),
    /** Test-fixture scene: loaded only with the dev flag, refused in production (m2-plan decision 5). */
    test_fixture: z.literal(true).optional(),
    parts: z.array(ScenePart).min(1),
    params: z.array(SceneParam).default([]),
    animations: z.array(SceneAnimation).default([]),
    camera_shots: z.array(CameraShot).default([]),
    overlays: z.array(SceneOverlay).default([]),
    presets: z.array(ScenePreset).default([]),
    learner_controls: z.array(LearnerControl).default([]),
    /** The 3D asset this scene draws, if any (its manifest is in the capability registry). */
    asset: AssetId.optional(),
    /**
     * May the engine put this scene on stage by itself (the starting scene, or the scene for a concept
     * the answer named)? False for a scene that should appear only when the professor selects it, like
     * an analogy's picture that hands over to another scene (slice B, 17 Oct 2026).
     */
    auto_select: z.boolean().default(true),
    /** Human-written handovers to other scenes: which settings and parts carry across. */
    handover: z.array(SceneHandover).default([]),
    /** Fixed inputs for the scene's solver (SI, unit in the name). Never shown as results. */
    solver: z.object({ id: z.string().min(1), constants: z.record(z.string().regex(/_(m|kg|deg|m_per_s2|n_s_per_m|ratio)$/), z.number()) }).strict().optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    reviewRules(s, ctx);
    for (const [what, ids] of [
      ["part", s.parts.map((p) => p.id)],
      ["setting", s.params.map((p) => p.id)],
      ["animation", s.animations.map((a) => a.id)],
      ["camera shot", s.camera_shots.map((c) => c.id)],
      ["overlay", s.overlays.map((o) => o.id)],
      ["preset", s.presets.map((p) => p.id)],
    ] as const) {
      const dup = ids.find((id, i) => ids.indexOf(id) !== i);
      if (dup) ctx.addIssue({ code: "custom", message: `${s.id}: duplicate ${what} ID "${dup}"` });
    }
    // Camera shots and overlays name this scene's own parts.
    for (const c of s.camera_shots)
      for (const id of c.frame) if (!s.parts.some((p) => p.id === id)) ctx.addIssue({ code: "custom", message: `${s.id}: camera shot "${c.id}" frames "${id}", which is not one of this scene's parts` });
    for (const o of s.overlays)
      for (const id of o.anchors) if (!s.parts.some((p) => p.id === id)) ctx.addIssue({ code: "custom", message: `${s.id}: overlay "${o.id}" is pinned to "${id}", which is not one of this scene's parts` });
    // An animation's effect names one of this scene's own settings, never the learner's rating.
    for (const a of s.animations)
      for (const e of a.sets) {
        const p = s.params.find((x) => x.id === e.param);
        if (!p || p.learner_supplied) ctx.addIssue({ code: "custom", message: `${s.id}: animation "${a.id}" sets "${e.param}", which is not one of this scene's settings` });
      }
    // A preset sets this scene's own settings, inside their bounds, never the learner's rating.
    for (const pr of s.presets)
      for (const [k, v] of Object.entries(pr.values)) {
        const p = s.params.find((x) => x.id === k);
        if (!p || p.learner_supplied) ctx.addIssue({ code: "custom", message: `${s.id}: preset "${pr.id}" sets "${k}", which is not one of this scene's settings` });
        else if (v < p.min || v > p.max) ctx.addIssue({ code: "custom", message: `${s.id}: preset "${pr.id}" sets ${k} = ${v}, outside ${p.min}–${p.max} ${p.unit}` });
      }
    // A learner control names one of this scene's own settings (never the learner's own rating), and a
    // switch's preset exists and sets it; no spoken name is used twice.
    const spoken = new Set<string>();
    for (const c of s.learner_controls) {
      const p = s.params.find((x) => x.id === c.param);
      if (!p || p.learner_supplied) ctx.addIssue({ code: "custom", message: `${s.id}: learner control "${c.param}" is not one of this scene's settings` });
      if (c.switch && !s.presets.find((x) => x.id === c.switch!.on_preset)?.values[c.param]) ctx.addIssue({ code: "custom", message: `${s.id}: switch for "${c.param}" names preset "${c.switch.on_preset}", which does not set it above 0` });
      for (const n of [...c.names, ...(c.switch?.names ?? [])]) {
        if (spoken.has(n)) ctx.addIssue({ code: "custom", message: `${s.id}: the spoken name "${n}" is used twice` });
        spoken.add(n);
      }
    }
    // A handover names this scene's own settings and parts (the target's are checked by the registry loader).
    for (const h of s.handover) {
      for (const m of h.settings) if (!s.params.some((p) => p.id === m.from)) ctx.addIssue({ code: "custom", message: `${s.id}: handover to "${h.to}" carries "${m.from}", which is not one of this scene's settings` });
      for (const m of h.parts) if (!s.parts.some((p) => p.id === m.from)) ctx.addIssue({ code: "custom", message: `${s.id}: handover to "${h.to}" maps part "${m.from}", which is not one of this scene's parts` });
    }
  });
export type SceneManifest = z.infer<typeof SceneManifest>;

/** Minimal concept node for now (the full concept graph is M4). */
export const ConceptSeed = z
  .object({
    id: ConceptId,
    title: z.string().min(1),
    review_status: ReviewStatus,
    /** Skipping or assigning work on this concept needs the learner's explicit acknowledgement. M4 decides which concepts get it. */
    safety_critical: z.boolean().default(false),
    /** Concepts to understand first (docs/m4-plan.md §1); each must exist in the graph. */
    prerequisites: z.array(ConceptId).default([]),
    /** How far Aili can go with it (architecture §10). Absent: not decided yet. */
    coverage: z.enum(["lab", "guided", "discussion"]).optional(),
    /** What the learner should take away at each level (L1 intuition, L2 quantitative, L3 design and limits). */
    levels: z.object({ L1: z.string().min(1), L2: z.string().min(1), L3: z.string().min(1) }).strict().optional(),
    /** Misconceptions to watch for (from a human-written reading guide). */
    misconceptions: z.array(z.string().min(1)).default([]),
  })
  .strict();
export type ConceptSeed = z.infer<typeof ConceptSeed>;

export { REVIEW_LABEL } from "./labels";

/**
 * Teaching thresholds (config/teaching-thresholds.json): the servo + arm scene's torque margin
 * bands, margin = the learner's rated torque ÷ the solver's needed torque. Config, not code: a
 * design choice for Lucky, not engineering fact, and labelled as such until a roboticist reviews it.
 */
export const TeachingThresholds = z
  .object({
    _about: z.string().min(1),
    torque_margin: z
      .object({
        fail_below: z.number().positive(),
        pass_at_or_above: z.number().positive(),
        label: z.string().min(1),
        review_status: ReviewStatus,
      })
      .strict()
      .refine((t) => t.fail_below < t.pass_at_or_above, "fail_below must be below pass_at_or_above"),
    /**
     * The drone altitude scene's checks strip (Oct 22 2026): the gap at the end of a run as a share of the
     * set height, and the bounce in metres; between the two numbers is Warn. The stability flag maps
     * settled → Pass, still oscillating → Warn, not dying out → Fail. A design choice, labelled as such.
     */
    drone_checks: z
      .object({
        gap_share: z.object({ pass_at_or_below: z.number().positive(), fail_above: z.number().positive() }).strict(),
        bounce_m: z.object({ pass_at_or_below: z.number().positive(), fail_above: z.number().positive() }).strict(),
        label: z.string().min(1),
        review_status: ReviewStatus,
      })
      .strict()
      .refine((t) => t.gap_share.pass_at_or_below < t.gap_share.fail_above && t.bounce_m.pass_at_or_below < t.bounce_m.fail_above, "each pass bound must be below its fail bound"),
  })
  .strict();
export type TeachingThresholds = z.infer<typeof TeachingThresholds>;
