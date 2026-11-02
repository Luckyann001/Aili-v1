import { describe, expect, it } from "vitest";
import { createFakeDirector, createFakeRouter, TurnSession, type TurnEvent } from "./index";
import { fixtureRegistry } from "./__fixtures__/registry";

// The stage director's cues (V1, Nov 2 2026) through a whole turn: the scripted "stage-cues" case puts
// the drone on stage, calls a camera shot and an overlay by name and plays an animation; all pass.

const DRONE = ["ctl.open-vs-closed-loop", "ctl.error", "ctl.proportional", "ctl.derivative", "ctl.integral", "ctl.steady-state-error", "ctl.overshoot"];

describe("a turn with stage cues", () => {
  it("passes the checks and sends the camera shot, the overlay and the animation, in order", async () => {
    const s = new TurnSession({ registry: fixtureRegistry().registry, director: createFakeDirector("stage-cues"), router: createFakeRouter(), state: { history: { posture: "learning", learner_level: "some_knowledge", entries: [] } }, concepts: DRONE, level: "L2" });
    const events: TurnEvent[] = [];
    await s.run({ text: "show me the sensor" }, (e) => events.push(e));
    expect(events.at(-1)?.type, JSON.stringify(events.at(-1))).toBe("turn.done");
    const actions = events.flatMap((e) => (e.type === "action" ? [e.action] : []));
    expect(actions.map((a) => a.type)).toEqual(["select_scene", "camera_shot", "show_overlay", "play_animation"]);
    expect(actions[1]).toMatchObject({ shot: "height-sensor" });
    expect(actions[2]).toMatchObject({ overlay: "loop-steps" });
  });
});
