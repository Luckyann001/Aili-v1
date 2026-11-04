import type { TryIt } from "@aili/schemas";
import { settingsOf } from "@/scene/handover";
import { useScene } from "@/scene/sceneStore";
import { useLesson } from "./store";

// "Try it yourself" (V1 part 4): after its narration a beat hands the stage to the learner and waits
// until their own experiment meets its criterion: settings in ranges and, when it asks for a result, a
// run they pressed whose settings and solver results are in ranges.

type Range = { min?: number; max?: number };
const inRange = (v: number | undefined, r: Range) => v !== undefined && (r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max);

/** Whether these settings (and this run's results, if the criterion asks for them) meet the criterion. */
export function meets(t: TryIt, settings: Record<string, number>, result: { final_error_m: number; overshoot_m: number } | null): boolean {
  if (!Object.entries(t.settings).every(([k, r]) => inRange(settings[k], r))) return false;
  if (!t.result) return true;
  if (!result) return false;
  return (!t.result.final_error_m || inRange(result.final_error_m, t.result.final_error_m)) && (!t.result.overshoot_m || inRange(result.overshoot_m, t.result.overshoot_m));
}

/**
 * Resolves true once the learner's experiment meets the criterion: for a result, a run newer than
 * `afterSeq` that has finished; false if the lesson moved on first (its revision changed).
 */
export function experimentMet(t: TryIt, afterSeq: number, rev: number): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      if (useLesson.getState().rev !== rev) return done(false);
      const s = useScene.getState();
      if (t.result) {
        const run = s.droneRun;
        if (run && run.seq > afterSeq && !s.dronePlaying && meets(t, run.settings as unknown as Record<string, number>, run.result)) done(true);
      } else if (meets(t, settingsOf(s.activeScene, s), null)) done(true);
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
