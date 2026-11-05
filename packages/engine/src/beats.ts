import { BeatScript, MOVES_FOR_KIND, NOT_SURE, type SceneManifest } from "@aili/schemas";
import { checkNarration } from "./narration";
import { applyStageSetting, stageDefaults, type StageSettings } from "./stage";

// Validates a scripted beat sequence against the scene registry, before anything plays:
// - every scene, part, setting and animation ID exists (in the scene active at that point);
// - every set_parameter value is inside the setting's bounds;
// - narration has no hard-coded numbers (placeholders only, from the allowed list);
// - pacing (behavior spec A5): at most one question per beat, and never two question beats in a
//   row without a reveal or link beat that gives something back in between;
// - a commit beat follows a beat that offered choices; feedback refers to real choices;
// - each beat's move fits its kind (behavior spec A3); framing beats ask no question;
// - every choice list offers "Not sure", and feedback about it has its own wording;
// - a preset exists in the scene on stage; a run needs a scene with a solver, and a run that starts at
//   hover needs an I gain above zero in the settings at that point (the I term holds the weight);
// - every stage action is tied to a sentence (V1 slice 2), and a cue word is a word of that sentence.
//   The beat's own actions are only its choices and, on a beat that waits for the learner's Run, the
//   setup before the run (nothing has been said yet then).

/** Solvers that run over time, so a beat can press Run on them. The others are single calculations. */
/** (The test-fixture copy runs the same code, for demo mode and the recorded live path.) */
export const RUNNABLE_SOLVERS: ReadonlySet<string> = new Set(["solver.pid-altitude-1d", "solver.fx-pid-altitude-1d"]);

/** Where `word` starts in `text` as a whole word, ignoring case; -1 if absent (the page's cue scheduler matches the same way). */
export function cueIndexOf(text: string, word: string): number {
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return -1;
  const m = new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped})(?![\\p{L}\\p{N}])`, "iu").exec(text);
  return m ? m.index + m[1]!.length : -1;
}

export interface BeatContext {
  scenes: SceneManifest[];
  /** Placeholder names the solvers can fill, e.g. "effort_far_vs_near". */
  placeholders: readonly string[];
}

export function validateBeats(raw: unknown, ctx: BeatContext): { script: BeatScript | null; errors: string[] } {
  const parsed = BeatScript.safeParse(raw);
  if (!parsed.success) {
    return { script: null, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(script)"}: ${i.message}`) };
  }
  const script = parsed.data;
  const { paths, errors } = methodPaths(script.beats);
  // Each way the lesson can play (its default, and each alternative method swapped in) is checked whole.
  for (const p of paths) for (const e of checkPath(p.beats, ctx)) errors.push(p.label ? `${e} (when ${p.label})` : e);
  return { script: errors.length ? null : script, errors: [...new Set(errors)] };
}

type Beat = BeatScript["beats"][number];

/**
 * The method selector's alternatives (V1 part 3): a unit's beats are contiguous; its default method is
 * its first beat's; each other method's beats are one contiguous run. Returns every way the lesson can
 * play: the default (alternatives left out), and the default with each alternative in its unit's place.
 */
export function methodPaths(beats: readonly Beat[]): { paths: Array<{ label: string | null; beats: Beat[] }>; errors: string[] } {
  const errors: string[] = [];
  const units = new Map<string, { first: number; last: number; methods: string[] }>();
  beats.forEach((b, i) => {
    if (!b.unit) return;
    if (!b.method) errors.push(`beat ${b.id}: a beat in unit "${b.unit}" names its method`);
    const u = units.get(b.unit);
    if (!u) return void units.set(b.unit, { first: i, last: i, methods: [b.method ?? ""] });
    if (u.last !== i - 1) errors.push(`beat ${b.id}: unit "${b.unit}" is split; its beats must be together`);
    if (u.methods.at(-1) !== b.method) {
      if (u.methods.includes(b.method ?? "")) errors.push(`beat ${b.id}: unit "${b.unit}" has its ${b.method} beats in two places`);
      u.methods.push(b.method ?? "");
    }
    u.last = i;
  });
  const defaultOf = (unit: string) => units.get(unit)!.methods[0];
  const keep = (b: Beat, swap?: { unit: string; method: string }) => !b.unit || b.method === (swap && b.unit === swap.unit ? swap.method : defaultOf(b.unit));
  const choices: Array<{ label: string | null; swap?: { unit: string; method: string } }> = [{ label: null }];
  for (const [unit, u] of units) for (const method of u.methods.slice(1)) choices.push({ label: `unit ${unit} is taught by ${method}`, swap: { unit, method } });
  const paths: Array<{ label: string | null; beats: Beat[] }> = [];
  for (const c of choices) {
    const methodOf = (unit: string) => (c.swap && c.swap.unit === unit ? c.swap.method : defaultOf(unit));
    // A beat for one method only (only_if.method) plays on that method's path.
    const base = beats.filter((b) => keep(b, c.swap) && (!b.only_if?.method || (units.has(b.only_if.method.unit) && methodOf(b.only_if.method.unit) === b.only_if.method.method)));
    // A second try (only_if.missed) is checked both ways: when the learner missed the question, and when not.
    const tries = [...new Set(base.filter((b) => b.only_if?.missed).map((b) => b.only_if!.missed!))];
    paths.push({ label: c.label, beats: base.filter((b) => !b.only_if?.missed) });
    for (const q of tries) paths.push({ label: [c.label, `the learner missed ${q}`].filter(Boolean).join(", "), beats: base.filter((b) => !b.only_if?.missed || b.only_if.missed === q) });
  }
  for (const b of beats) {
    if (b.only_if?.method && !units.get(b.only_if.method.unit)?.methods.includes(b.only_if.method.method)) errors.push(`beat ${b.id}: only_if names unit "${b.only_if.method.unit}" taught by ${b.only_if.method.method}, which the lesson does not have`);
    const q = b.only_if?.missed;
    if (q && !beats.some((x) => x.id === q && x.actions.some((a) => a.type === "show_choices"))) errors.push(`beat ${b.id}: only_if.missed names "${q}", which is not a question with choices`);
  }
  return { paths, errors };
}

function checkPath(beats: readonly Beat[], ctx: BeatContext): string[] {
  const script = { beats };
  const errors: string[] = [];
  const byId = new Map(ctx.scenes.map((s) => [s.id, s]));
  let scene: SceneManifest | undefined;
  let settings: StageSettings = {};
  /** The scene before the one on stage, with its settings as it was left (return_scene goes back to it). */
  let saved: { scene: SceneManifest; settings: StageSettings } | undefined;
  let questionPending = false;
  const choicesByBeat = new Map<string, string[]>();
  const seen = new Set<string>();

  script.beats.forEach((beat, bi) => {
    const at = `beat ${beat.id}`;
    if (seen.has(beat.id)) errors.push(`${at}: duplicate beat ID`);
    seen.add(beat.id);
    if (!MOVES_FOR_KIND[beat.kind].includes(beat.move)) {
      errors.push(`${at}: move "${beat.move}" does not fit a ${beat.kind} beat (allowed: ${MOVES_FOR_KIND[beat.kind].join(", ")})`);
    }

    const waitsForRun = beat.actions.some((a) => a.type === "run_simulation" && a.by === "learner");
    for (const a of beat.actions)
      if (a.type !== "show_choices" && !waitsForRun) errors.push(`${at}: ${a.type} belongs to the sentence it goes with (narration actions); only choices, and the setup before a learner's Run, sit on the beat`);
    for (const n of beat.narration)
      for (const a of n.actions) {
        if (a.type === "show_choices" || (a.type === "run_simulation" && a.by === "learner")) errors.push(`${at} ${n.id}: ${a.type === "show_choices" ? "choices" : "a learner's Run"} belong to the beat, not to a sentence`);
        if ("cue_word" in a && a.cue_word && cueIndexOf(n.text, a.cue_word) < 0) errors.push(`${at} ${n.id}: cue word "${a.cue_word}" is not a word of this sentence`);
      }
    const ordered = [...beat.actions, ...beat.narration.flatMap((n) => n.actions)];

    for (const a of ordered) {
      if (a.type === "select_scene") {
        if (a.transition === "dissolve" && !scene?.handover.some((h) => h.to === a.scene && h.parts.length > 0))
          errors.push(`${at}: a dissolve to "${a.scene}" needs a handover that maps parts from the scene on stage`);
        if (scene && scene.id !== a.scene) saved = { scene, settings };
        scene = byId.get(a.scene);
        if (!scene) errors.push(`${at}: unknown scene "${a.scene}"`);
        else settings = stageDefaults(scene);
        continue;
      }
      if (a.type === "return_scene") {
        if (!saved) {
          errors.push(`${at}: return_scene with no earlier scene to return to`);
          continue;
        }
        const back = saved;
        saved = scene ? { scene, settings } : undefined;
        ({ scene, settings } = back);
        continue;
      }
      if (a.type === "show_choices") {
        const ids = a.choices.map((c) => c.id);
        if (new Set(ids).size !== ids.length) errors.push(`${at}: duplicate choice IDs`);
        if (!ids.includes(NOT_SURE)) errors.push(`${at}: choices must include "${NOT_SURE}" ("Not sure")`);
        choicesByBeat.set(beat.id, ids);
        continue;
      }
      if (!scene) {
        errors.push(`${at}: ${a.type} before any select_scene`);
        continue;
      }
      if (a.type === "highlight_part" && !scene.parts.some((p) => p.id === a.part)) {
        errors.push(`${at}: part "${a.part}" is not in scene "${scene.id}"`);
      }
      if (a.type === "play_animation" && !scene.animations.some((x) => x.id === a.animation)) {
        errors.push(`${at}: animation "${a.animation}" is not in scene "${scene.id}"`);
      }
      if (a.type === "camera_shot" && !scene.camera_shots.some((x) => x.id === a.shot)) {
        errors.push(`${at}: camera shot "${a.shot}" is not in scene "${scene.id}"`);
      }
      if (a.type === "show_overlay" && !scene.overlays.some((x) => x.id === a.overlay)) {
        errors.push(`${at}: overlay "${a.overlay}" is not in scene "${scene.id}"`);
      }
      if (a.type === "set_parameter") {
        const p = scene.params.find((x) => x.id === a.param);
        if (!p) errors.push(`${at}: setting "${a.param}" is not in scene "${scene.id}"`);
        else if (a.value < p.min || a.value > p.max) errors.push(`${at}: ${a.param} = ${a.value} is outside ${p.min}–${p.max} ${p.unit}`);
        else settings = applyStageSetting(scene, settings, a.param, a.value);
      }
      if (a.type === "apply_preset") {
        const preset = scene.presets.find((x) => x.id === a.preset);
        if (!preset) errors.push(`${at}: preset "${a.preset}" is not in scene "${scene.id}" (presets: ${scene.presets.map((x) => x.id).join(", ") || "none"})`);
        else for (const [k, v] of Object.entries(preset.values)) settings = applyStageSetting(scene, settings, k, v);
      }
      if (a.type === "run_simulation") {
        if (!scene.solver || !RUNNABLE_SOLVERS.has(scene.solver.id)) errors.push(`${at}: scene "${scene.id}" has no simulation to run`);
        else if (a.start === "hover" && !((settings.ki_n_per_m_s ?? 0) > 0)) errors.push(`${at}: a run that starts at hover needs ki_n_per_m_s above 0 (the I term holds the weight)`);
      }
    }

    // A try-it beat names this scene's own settings, inside their bounds; a result needs a simulation to run.
    if (beat.try_it) {
      if (!scene) errors.push(`${at}: try_it before any select_scene`);
      for (const [k, r] of Object.entries(beat.try_it.settings)) {
        const p = scene?.params.find((x) => x.id === k);
        if (!p || p.learner_supplied) errors.push(`${at}: try_it names "${k}", which is not one of the settings on stage`);
        else if ((r.min !== undefined && (r.min < p.min || r.min > p.max)) || (r.max !== undefined && (r.max < p.min || r.max > p.max))) errors.push(`${at}: try_it's range for ${k} is outside ${p.min}–${p.max} ${p.unit}`);
      }
      if (beat.try_it.result && !(scene?.solver && RUNNABLE_SOLVERS.has(scene.solver.id))) errors.push(`${at}: try_it asks for a run's result, but the scene on stage has no simulation to run`);
      if (choicesByBeat.has(beat.id)) errors.push(`${at}: a try-it beat hands over the stage; it asks no question with choices`);
    }

    const texts = [
      ...(beat.try_it ? [{ where: `${at} try_it hint`, text: beat.try_it.hint }] : []),
      ...beat.narration.map((n) => ({ where: `${at} ${n.id}`, text: n.text })),
      ...(beat.feedback ? [{ where: `${at} feedback`, text: `${beat.feedback.correct} ${beat.feedback.incorrect} ${beat.feedback.unsure ?? ""}` }] : []),
      ...(beat.explanation
        ? [{ where: `${at} explanation`, text: [beat.explanation.title, beat.explanation.body, ...beat.explanation.assumptions, ...beat.explanation.limits].join(" ") }]
        : []),
    ];
    for (const t of texts) errors.push(...checkNarration(t.text, ctx.placeholders, t.where));

    const questions = beat.narration.reduce((n, x) => n + (x.text.match(/\?/g)?.length ?? 0), 0);
    if (beat.kind === "framing" && questions > 0) errors.push(`${at}: a framing beat explains the setup and asks no question`);
    if (beat.kind === "explain" && questions > 0) errors.push(`${at}: an explain beat explains and asks no question`);
    if (beat.kind === "explain" && beat.concepts.length === 0) errors.push(`${at}: an explain beat names the concept it explains (concepts is empty)`);
    if (questions > 1) errors.push(`${at}: ${questions} questions in one beat (at most one open question)`);
    if (questions === 1) {
      if (questionPending) errors.push(`${at}: a second question before anything was given back (add a reveal or link beat first)`);
      questionPending = true;
    }
    if (beat.kind === "explain" || beat.kind === "reveal" || beat.kind === "link") questionPending = false;

    if (beat.kind === "commit") {
      const prev = script.beats[bi - 1];
      if (!prev || !choicesByBeat.has(prev.id)) errors.push(`${at}: a commit beat must follow a beat that offers choices`);
    }
    if (beat.feedback) {
      const choices = choicesByBeat.get(beat.feedback.about);
      if (!choices) errors.push(`${at}: feedback refers to "${beat.feedback.about}", which offered no choices`);
      else if (!choices.includes(beat.feedback.correct_choice)) errors.push(`${at}: correct_choice "${beat.feedback.correct_choice}" is not one of ${choices.join(", ")}`);
      else if (choices.includes(NOT_SURE) && !beat.feedback.unsure) errors.push(`${at}: feedback needs "unsure" wording for "Not sure"`);
    }
  });

  return errors;
}
