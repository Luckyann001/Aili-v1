import { describe, expect, it } from "vitest";
import { staticTorqueSingleLink } from "@aili/solvers";
import passages from "../../../../content/voice/passages.json";
import { DEFAULT_DRONE_SETTINGS } from "@/scene/drone";
import { runDrone, runPlaceholders } from "@/scene/droneRun";

// The blind voice pick's passages (V1 part 2): every number a voice reads comes from a solver run.

const say = (id: string) => passages.passages.find((p) => p.id === id)!.text;
const pOnly = (kp: number) => runPlaceholders(runDrone({ ...DEFAULT_DRONE_SETTINGS, kp_n_per_m: kp, ki_n_per_m_s: 0, kd_n_s_per_m: 0 }, "run", 1)).final_error_m;

describe("voice passages", () => {
  it("five passages, with the terms a voice must say right", () => {
    expect(passages.passages).toHaveLength(5);
    const all = passages.passages.map((p) => p.text).join(" ");
    for (const term of ["derivative", "Kp", "newton-metres", "proportional", "integral", "Ki", "Kd"]) expect(all).toContain(term);
  });

  it("the numbers are the solvers'", () => {
    expect(say("p-gap")).toContain(`short by ${pOnly(10)}.`);
    expect(say("kp")).toContain(`shrinks to ${pOnly(30)},`);
    const t = staticTorqueSingleLink({ arm_length_m: 0.2, payload_kg: 0.3, arm_kg_per_m: 0.25, angle_deg: 0 });
    expect(say("torque")).toContain(`takes ${t.torque_nm.toFixed(3)} newton-metres`);
  });
});
