"use client";

import { useCallback, useEffect, useRef } from "react";
import { relativeEffort } from "@aili/solvers";
import { LEVER_LENGTH_M } from "@/scene/layout";
import { LEVER_SOLVER } from "@/scene/manifests";
import type { SceneId } from "@/scene/models";
import { cameraShot, dissolveTo, playAnimation, showOverlay } from "@/scene/cues";
import { runPlaceholders } from "@/scene/droneRun";
import { useScene, type SceneState } from "@/scene/sceneStore";
import { lessonClock } from "@/scene/stageClock";
import { prefersReducedMotion } from "@/scene/useDronePlayback";
import { useVoice } from "@/voice/store";
import { cueIndex, scheduleCues } from "@/voice/cueScheduler";
import type { LineHook } from "@/voice/useVoiceController";
import { feedbackText, fill, type BeatDef } from "./runner";
import { decide, startVisit } from "./methodLog";
import { experimentMet } from "./tryIt";
import { useLesson } from "./store";

/** Closing line after the check: one answer is evidence, not mastery (behavior spec A8). */
export const CLOSING_LINE = "That's one answer, not a test result. We'll come back to this idea in another way later.";

/** Relative effort (0–1, no units) for the lever with the weight at `d` metres, from the solver. */
export const leverEffort = (d: number) =>
  relativeEffort({ ...LEVER_SOLVER, weight_distance_m: Math.min(LEVER_SOLVER.lever_length_m, Math.max(0, d)) });

/** Values the narration's {{placeholders}} may use. All numbers come from the solver: the lever's, and the drone's latest run. */
function placeholderValues(): Record<string, string> {
  const nearD = 0.05;
  const ratio = leverEffort(LEVER_LENGTH_M) / leverEffort(nearD);
  const run = useScene.getState().droneRun;
  return { effort_far_vs_near: String(Math.round(ratio)), ...(run ? runPlaceholders(run) : {}) };
}

/** The hint while a beat waits for the learner's Run press. */
export const PRESS_RUN = "Press Run in the drone controls when you're ready.";

type Action = NonNullable<BeatDef["actions"]>[number];
const learnerRun = (beat: BeatDef) => (beat.actions ?? []).find((a) => a.type === "run_simulation" && a.by === "learner");

/**
 * Resolves true once a drone run newer than `afterSeq` has finished playing, false if the lesson moved on
 * first (stopped, restarted or answered: its revision changed).
 */
function runFinished(afterSeq: number, rev: number): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      if (useLesson.getState().rev !== rev) return done(false);
      const s = useScene.getState();
      if (s.droneRun && s.droneRun.seq > afterSeq && !s.dronePlaying) done(true);
    };
    const offScene = useScene.subscribe(check);
    const offLesson = useLesson.subscribe(check);
    const done = (ok: boolean) => {
      offScene();
      offLesson();
      resolve(ok);
    };
    check();
  });
}

/** What counts as the learner changing the stage while the lesson is paused. */
const stageKey = (s: SceneState) => JSON.stringify([s.activeScene, s.droneRun?.seq ?? 0, s.drone.settings, s.servo, s.leverDistance_m, s.bagReach_m, s.servoView, s.exploded]);

/** After an animation finishes, the result stays on screen at least this long before the next beat. */
export const RESULT_HOLD_MS = 2500;

interface Voice {
  say: (lines: readonly string[], onDone: () => void, opts?: { onLine?: LineHook }) => number;
}

/**
 * Plays the current beat: applies its actions, speaks its narration through the voice controller
 * (so captions, mute and interrupt keep working), then reports the beat as ended. An interrupt or
 * a new question (anything that moves the voice revision on) stops the lesson; actions from an
 * old lesson revision are dropped.
 */
export function useLessonPlayer(voice: Voice) {
  const status = useLesson((s) => s.status);
  const beatIndex = useLesson((s) => s.beatIndex);
  const rev = useLesson((s) => s.rev);
  const voiceRev = useRef<number | null>(null);
  /** True while the lesson itself is starting speech, so its own revision bump isn't read as a stop. */
  const saying = useRef(false);
  const sayOwn = useCallback(
    (lines: readonly string[], onDone: () => void, onLine?: LineHook) => {
      saying.current = true;
      try {
        voiceRev.current = voice.say(lines, onDone, onLine ? { onLine } : {});
      } finally {
        saying.current = false;
      }
    },
    [voice],
  );

  const current = useCallback((r: number) => useLesson.getState().rev === r, []);
  /** The sentence playing now (for a pause), the actions this beat has already run, and its unfinished work. */
  const at = useRef<{ beatIndex: number; line: number } | null>(null);
  const fired = useRef(new Set<object>());
  const work = useRef<Promise<void>[]>([]);

  // Slide the weight to the far end (shared with live turns: scene/animations.ts).
  const applyActions = useCallback(
    (all: readonly Action[], r: number): Promise<void> => {
      const apply = (actions: readonly Action[]): Promise<void> => {
        const work: Promise<void>[] = [];
        for (const [i, a] of actions.entries()) {
          if (!current(r)) break; // stale: the lesson was stopped or moved on
          // Once per beat: a Continue after a pause replays its sentence, not what that sentence already did.
          if (fired.current.has(a)) continue;
          fired.current.add(a);
          const scene = useScene.getState();
          switch (a.type) {
            case "select_scene":
              if (a.transition === "dissolve" && scene.activeScene !== a.scene) {
                // A dissolve: the rest of these actions wait until the new scene is up (V1 slice 5).
                const rest = actions.slice(i + 1);
                work.push(dissolveTo(() => useScene.getState().setScene(a.scene as SceneId), scene.activeScene, a.scene as SceneId, lessonClock).then(() => (current(r) ? apply(rest) : undefined)));
                return Promise.all(work).then(() => undefined);
              }
              scene.setScene(a.scene as SceneId);
              break;
            case "set_parameter":
              if (a.param === "weight_distance_m") scene.setLeverDistance(a.value as number);
              else if (scene.activeScene === "drone-altitude") scene.setDroneSetting(a.param as string, a.value as number);
              else scene.setParam(a.param as never, a.value as number);
              break;
            case "apply_preset":
              scene.applyDronePreset(a.preset as string);
              break;
            case "run_simulation":
              // Aili's run plays while she speaks; a learner's run is waited for before the beat speaks.
              if (a.by === "aili") {
                const before = scene.droneRun?.seq ?? 0;
                scene.startDroneRun("run", { snap: prefersReducedMotion(), start: (a.start as "ground" | "hover" | undefined) ?? "ground" });
                work.push(runFinished(before, r).then(() => undefined));
              }
              break;
            case "highlight_part":
              scene.highlight(a.part as string);
              break;
            case "play_animation":
              if (a.animation === "slide-weight-out") {
                useLesson.getState().setGauge(true);
                useLesson.getState().setRevealDone(false);
                work.push(
                  playAnimation("slide-weight-out", () => current(r), lessonClock)
                    .then(() => {
                      if (current(r)) useLesson.getState().setRevealDone(true);
                    })
                    // Keep the result visible before moving on, even if the narration finished first.
                    .then(() => new Promise<void>((done) => setTimeout(done, RESULT_HOLD_MS))),
                );
              } else {
                // Any other animation the stage knows (the drone's feedback loop), as a live turn plays it.
                work.push(playAnimation(a.animation as string, () => current(r), lessonClock));
              }
              break;
            case "camera_shot":
              cameraShot(a.shot as string);
              break;
            case "return_scene":
              scene.returnScene();
              break;
            case "show_overlay":
              showOverlay(a.overlay as string);
              break;
            // show_choices is handled by the runner once the narration ends.
          }
        }
        return Promise.all(work).then(() => undefined);
      };
      return apply(all);
    },
    [current],
  );

  // Play a beat whenever the runner enters "playing" (start, next beat, answer, resume).
  useEffect(() => {
    const lesson = useLesson.getState();
    if (status !== "playing" || !lesson.beats) return;
    const beat = lesson.beats[beatIndex]!;
    const r = rev;
    // Nothing on stage stays paused once the lesson plays again (a Continue resumes it, a replay lets it go).
    const unpause = () => {
      lessonClock.resume();
      useScene.getState().setStagePaused(false);
    };
    const pause = lesson.pause && lesson.pause.beatIndex === beatIndex ? lesson.pause : null;
    // The method selector (V1 part 3): a unit's first beat asks it which method to teach the unit by,
    // records the decision, and goes to that method's beats when the lesson has them.
    if (beat.unit && !lesson.methods[beat.unit] && lesson.lessonId) {
      if (lesson.beats.findIndex((b) => b.unit === beat.unit) === beatIndex) startVisit();
      const d = decide(lesson.lessonId, lesson.beats, beat.unit);
      useLesson.getState().dispatch({ type: "chooseMethod", rev: r, unit: beat.unit, method: d.played });
      if (useLesson.getState().rev !== r) return; // moved to the chosen method's first beat: played from there
    }
    if (!pause) {
      fired.current = new Set();
      work.current = [];
    }
    if (beat.kind === "framing" && !pause) useLesson.getState().setGauge(false);
    const speak = (from = 0) => {
      unpause();
      const values = placeholderValues();
      const lines = beat.narration.map((n) => fill(n.text, values));
      // Feedback about an earlier answer (the reveal compares with the prediction), in plain words.
      if (beat.feedback && beat.feedback.about !== beat.id) {
        const text = feedbackText(beat.feedback, lesson.answers[beat.feedback.about]);
        if (text) lines.push(text);
      }
      // The beat's own actions first (choices are shown by the runner after the narration), then each
      // sentence's as it starts, or on its cue word; anything still waiting fires as the sentence ends.
      work.current.push(applyActions((beat.actions ?? []).filter((a) => a.type !== "show_choices"), r));
      const onLine: LineHook = (i) => {
        const seq = i + from;
        at.current = { beatIndex, line: seq };
        const own = beat.narration[seq]?.actions ?? [];
        if (!own.length || !current(r)) return;
        work.current.push(applyActions(own.filter((a) => !a.cue_word), r));
        const cued = own.filter((a) => a.cue_word);
        if (!cued.length) return;
        return scheduleCues(cued.map((a) => ({ at: Math.max(0, cueIndex(lines[seq]!, a.cue_word!)), fire: () => void work.current.push(applyActions([a], r)) })));
      };
      let spoken = false;
      sayOwn(
        lines.slice(from),
        () => {
          spoken = true;
          void Promise.all(work.current).then(() => {
            if (!spoken || !current(r)) return;
            // "Try it yourself": the stage is the learner's until their experiment meets the criterion.
            const t = beat.try_it;
            if (t) {
              useLesson.getState().setAwaitingTry(true);
              useVoice.getState().setHint({ text: t.hint, kind: "info" });
              void experimentMet(t, useScene.getState().droneRun?.seq ?? 0, r).then((ok) => {
                if (!ok || !current(r)) return;
                useVoice.getState().setHint(null);
                useLesson.getState().dispatch({ type: "beatEnded", rev: r, beatIndex });
              });
              return;
            }
            useLesson.getState().dispatch({ type: "beatEnded", rev: r, beatIndex });
          });
        },
        onLine,
      );
    };
    // Continue after a pause: carry on from the sentence it stopped on, with the stage as it was.
    if (pause) {
      useLesson.getState().dispatch({ type: "resumed" });
      speak(pause.line);
      return;
    }
    unpause();
    // A beat whose words need the learner's run: set the stage, wait for Run and the run's end, then speak.
    if (learnerRun(beat)) {
      // The run count when this beat first waited; a stop and Continue on the same beat keep it, so a
      // run already flown (or pressed while stopped) still counts.
      const kept = useLesson.getState().runBaseline;
      const before = kept && kept.beatIndex === beatIndex ? kept.seq : (useScene.getState().droneRun?.seq ?? 0);
      useLesson.getState().setRunBaseline({ beatIndex, seq: before });
      void applyActions((beat.actions ?? []).filter((a: Action) => a.type !== "run_simulation" && a.type !== "show_choices"), r);
      useLesson.getState().setAwaitingRun(true);
      useVoice.getState().setHint({ text: PRESS_RUN, kind: "info" });
      void runFinished(before, r).then((ok) => {
        if (!ok || !current(r)) return;
        useLesson.getState().setAwaitingRun(false);
        useVoice.getState().setHint(null);
        speak();
      });
      return;
    }
    speak();
  }, [status, beatIndex, rev, sayOwn, applyActions, current]);

  // After the last answer: say its feedback and the closing line.
  const answerFeedback = useLesson((s) => s.answerFeedback);
  useEffect(() => {
    if (status !== "done" || !answerFeedback) return;
    sayOwn([answerFeedback, CLOSING_LINE], () => {});
  }, [status, answerFeedback, sayOwn]);

  // While paused, the learner changing the stage (another scene, a run, a setting, the servo or the
  // explode) lets the paused motion go: it settles, and Continue replays the beat from its start.
  useEffect(
    () =>
      useScene.subscribe((s, prev) => {
        if (!useLesson.getState().pause || stageKey(s) === stageKey(prev)) return;
        lessonClock.resume();
        useScene.getState().setStagePaused(false);
        useLesson.getState().dispatch({ type: "dropPause" });
      }),
    [],
  );

  // A Run pressed while the lesson is stopped on a beat that waits for one: the lesson continues, and the
  // explanation plays once the run ends (the beat's run baseline is kept, so this run counts).
  useEffect(
    () =>
      useScene.subscribe((s, prev) => {
        if (!s.droneRun || s.droneRun.seq === prev.droneRun?.seq) return;
        const l = useLesson.getState();
        const beat = l.beats?.[l.beatIndex];
        if (l.status === "stopped" && beat && learnerRun(beat)) l.dispatch({ type: "resume" });
      }),
    [],
  );

  // Anything else that moves the voice on (Stop, Escape, a typed question, the mic) stops the lesson.
  useEffect(
    () =>
      useVoice.subscribe((v, prev) => {
        if (saying.current || v.rev === prev.rev || v.rev === voiceRev.current) return;
        const l = useLesson.getState();
        // Only an interruption while the lesson is speaking stops it (Stop, Escape, the mic, Space, a typed
        // question). Waiting for an answer or for Run, the mic, Space and Escape no longer stop it by accident.
        if (l.status === "playing" && !l.awaitingRun && !l.awaitingTry) {
          // Mid-sentence: the stage pauses with the voice (its motion and the drone's run stand still).
          const line = at.current?.beatIndex === l.beatIndex ? at.current.line : undefined;
          if (line !== undefined) {
            lessonClock.pause();
            useScene.getState().setStagePaused(true);
          }
          l.dispatch({ type: "stop", line });
        }
      }),
    [],
  );
}
