import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { methodPaths, validateBeats, validateRegistry } from "./index";

// The drone lesson's method alternatives (DRAFT for Lucky's review, not wired in): worked example,
// analogy and error analysis for each key idea (P, D, I). Merged into the lesson here only, after each
// unit's default beats; every way the lesson can then play must pass the beat checker.

const CONTENT = new URL("../../../content/robotics/", import.meta.url);
const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, CONTENT), "utf8"));
const dir = (d: string) => readdirSync(new URL(`${d}/`, CONTENT)).map((f) => ({ file: f, data: readJson(`${d}/${f}`) }));
const drafts = readJson("beats/drafts/drone-pid-alternatives.json");
type B = { id: string; unit?: string };

function merged() {
  const lesson = readJson("beats/drone-pid.json");
  for (const alt of drafts.alternatives as Array<{ unit: string; beats: B[] }>) {
    const last = lesson.beats.map((b: B) => b.unit).lastIndexOf(alt.unit);
    lesson.beats.splice(last + 1, 0, ...alt.beats);
  }
  return lesson;
}

describe("the drone lesson's method alternatives (draft)", () => {
  it("three alternatives (worked example, analogy, error analysis) for each of P, D and I", () => {
    const by = (drafts.alternatives as Array<{ unit: string; method: string }>).map((a) => `${a.unit}:${a.method}`);
    for (const u of ["p", "d", "i"]) for (const m of ["worked-example", "analogy", "error-analysis"]) expect(by).toContain(`${u}:${m}`);
    expect(by).toHaveLength(9);
  });

  it("merged into the lesson, every way it can play passes the checker (pacing, scenes, runs, placeholders, feedback)", () => {
    const scenes = validateRegistry(dir("scenes"), readJson("concepts.json")).scenes;
    const r = validateBeats(merged(), { scenes, placeholders: ["final_error_m", "overshoot_m"] });
    expect(r.errors).toEqual([]);
    expect(methodPaths(r.script!.beats).paths).toHaveLength(10); // the default and nine alternatives
  });

  it("each alternative leaves the drone as the next beats expect: a run of its own, with the unit's settings", () => {
    const presetFor: Record<string, string> = { p: "p-only", d: "p-d", i: "pid" };
    for (const alt of drafts.alternatives as Array<{ unit: string; method: string; beats: Array<{ actions?: Array<{ type: string; preset?: string }>; narration: Array<{ actions?: Array<{ type: string; preset?: string }> }> }> }>) {
      const all = alt.beats.flatMap((b) => [...(b.actions ?? []), ...b.narration.flatMap((n) => n.actions ?? [])]);
      expect(all.some((a) => a.type === "run_simulation"), `${alt.unit} ${alt.method} runs the drone`).toBe(true);
      const presets = all.filter((a) => a.type === "apply_preset").map((a) => a.preset);
      if (presets.length) expect(presets.at(-1), `${alt.unit} ${alt.method}`).toBe(presetFor[alt.unit]);
    }
  });
});
