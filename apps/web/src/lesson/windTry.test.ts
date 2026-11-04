import { describe, expect, it } from "vitest";
import script from "../../../../content/robotics/beats/drone-pid.json";
import { DEFAULT_DRONE_SETTINGS } from "@/scene/drone";
import { runDrone } from "@/scene/droneRun";
import { meets } from "./tryIt";

// The drone lesson's "try it yourself" (V1 part 4): switching I off in the steady wind meets the
// criterion, by the solver's own numbers; leaving I on does not.

const beat = script.beats.find((b) => b.id === "wind-try")!;
const wind = { ...DEFAULT_DRONE_SETTINGS, kp_n_per_m: 10, kd_n_s_per_m: 6, wind_force_n: 2, wind_start_s: 1, wind_duration_s: 14 };

describe("the wind try-it", () => {
  it("I off: the gap comes back, and the beat's criterion is met", () => {
    const s = { ...wind, ki_n_per_m_s: 0 };
    const r = runDrone(s, "run", 1).result;
    expect(r.final_error_m).toBeGreaterThan(0.05);
    expect(meets(beat.try_it as never, s, r)).toBe(true);
  });
  it("I on: not met", () => {
    const s = { ...wind, ki_n_per_m_s: 4 };
    expect(meets(beat.try_it as never, s, runDrone(s, "run", 1).result)).toBe(false);
  });
});
