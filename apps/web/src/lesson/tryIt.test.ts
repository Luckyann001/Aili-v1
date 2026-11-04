import { describe, expect, it } from "vitest";
import { meets } from "./tryIt";

// "Try it yourself" (V1 part 4): the criterion a learner's own experiment must meet.

const T = { hint: "Switch I off, then press Run.", settings: { ki_n_per_m_s: { max: 0 }, wind_force_n: { min: 1 } }, result: { final_error_m: { min: 0.05 } } };

describe("try it yourself", () => {
  it("settings in their ranges and, for a run, results in theirs", () => {
    expect(meets(T, { ki_n_per_m_s: 0, wind_force_n: 2 }, { final_error_m: 0.4, overshoot_m: 0 })).toBe(true);
    expect(meets(T, { ki_n_per_m_s: 4, wind_force_n: 2 }, { final_error_m: 0.4, overshoot_m: 0 })).toBe(false); // I still on
    expect(meets(T, { ki_n_per_m_s: 0, wind_force_n: 0 }, { final_error_m: 0.4, overshoot_m: 0 })).toBe(false); // no wind
    expect(meets(T, { ki_n_per_m_s: 0, wind_force_n: 2 }, null)).toBe(false); // no run yet
  });
  it("settings alone when no result is asked for", () => {
    expect(meets({ hint: "Slide the weight out.", settings: { weight_distance_m: { min: 0.25 } } }, { weight_distance_m: 0.3 }, null)).toBe(true);
  });
});
