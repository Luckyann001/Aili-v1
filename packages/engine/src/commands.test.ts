import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SceneManifest } from "@aili/schemas";
import { readCommand, readNumber } from "./commands";

// Learner commands (V1 part 4): read against the drone's learner controls and bounds.

const drone = SceneManifest.parse(JSON.parse(readFileSync(new URL("../../../content/robotics/scenes/drone-altitude.json", import.meta.url), "utf8")));
const at = { kp_n_per_m: 10, ki_n_per_m_s: 4, kd_n_s_per_m: 6, payload_kg: 0 };
const read = (t: string) => readCommand(t, drone, at);

describe("numbers", () => {
  it("digits and words", () => {
    expect([readNumber("30"), readNumber("0.5"), readNumber("thirty"), readNumber("twenty five"), readNumber("two point five"), readNumber("half"), readNumber("lots")]).toEqual([30, 0.5, 30, 25, 2.5, 0.5, null]);
  });
});

describe("commands", () => {
  it("turn off D, switch on the integral: off is 0, on is the PID preset's value", () => {
    expect(read("Turn off D.")).toEqual({ kind: "set", param: "kd_n_s_per_m", value: 0, heard: "turn off d", say: 'I heard "turn off d". Setting D gain (Kd) to 0 N·s/m.' });
    expect(read("switch on the integral")).toMatchObject({ param: "ki_n_per_m_s", value: 4 });
    expect(read("P off")).toMatchObject({ param: "kp_n_per_m", value: 0 });
  });
  it("set Kp to 30 (digits or words, with or without the unit)", () => {
    expect(read("set Kp to 30")).toMatchObject({ kind: "set", param: "kp_n_per_m", value: 30 });
    expect(read("set kp to thirty")).toMatchObject({ value: 30 });
    expect(read("set the target height to 2.5 metres")).toMatchObject({ param: "target_m", value: 2.5 });
  });
  it("make it heavier: the camera mass up one step from where it is", () => {
    expect(read("Make it heavier")).toMatchObject({ param: "payload_kg", value: 0.2 });
    expect(readCommand("lighter", drone, { payload_kg: 0.6 })).toMatchObject({ param: "payload_kg", value: 0.4 });
  });
  it("outside the bounds: refused, saying the range in plain words", () => {
    expect(read("set Kp to 90")).toEqual({ kind: "refuse", param: "kp_n_per_m", heard: "set kp to 90", say: 'I heard "set kp to 90". P gain (Kp) goes from 0 to 40 N/m, so I can\'t set it to 90.' });
    expect(read("make it lighter")).toMatchObject({ kind: "refuse", param: "payload_kg" });
  });
  it("a scene without learner controls (its manifest file has none): nothing is a command", () => {
    expect(readCommand("set kp to 30", { params: drone.params }, at)).toBeNull();
  });
  it("anything else is not a command (it goes to the lesson or the professor)", () => {
    for (const t of ["what does D do?", "why does it stay below the line", "turn", "set the mood to happy"]) expect(read(t), t).toBeNull();
  });
});

describe("the learner's settings sent with a turn", () => {
  it("only the scene's own settings, inside their bounds; anything else is refused and named", async () => {
    const { boundedSettings } = await import("./stage");
    const r = boundedSettings(drone, { kp_n_per_m: 30, kd_n_s_per_m: 99, torque_nm: 1, payload_kg: 0.4 }, { kp_n_per_m: 10 });
    expect(r.settings).toEqual({ kp_n_per_m: 30, payload_kg: 0.4 });
    expect(r.refused).toEqual(["kd_n_s_per_m", "torque_nm"]);
  });
  it("never the learner's own rating (entered from their datasheet)", async () => {
    const { boundedSettings } = await import("./stage");
    const servo = SceneManifest.parse(JSON.parse(readFileSync(new URL("../../../content/robotics/scenes/servo-arm.json", import.meta.url), "utf8")));
    const rated = servo.params.find((p) => p.learner_supplied)!;
    expect(boundedSettings(servo, { [rated.id]: rated.min }, {}).refused).toEqual([rated.id]);
  });
});
