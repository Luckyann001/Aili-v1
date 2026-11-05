import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { methodPaths, validateBeats, validateRegistry } from "./index";

// The drone lesson's method alternatives (approved by Lucky, Nov 5 2026, wired in): a worked example,
// an analogy and an error analysis for each key idea (P, D, I); predict-observe-explain stays the
// default. On P's analogy path the cruise-control analogy comes first; the spring is a second try only
// after a missed check, so no path plays two analogies in a row.

const CONTENT = new URL("../../../content/robotics/", import.meta.url);
const readJson = (rel: string) => JSON.parse(readFileSync(new URL(rel, CONTENT), "utf8"));
const dir = (d: string) => readdirSync(new URL(`${d}/`, CONTENT)).map((f) => ({ file: f, data: readJson(`${d}/${f}`) }));
const lesson = readJson("beats/drone-pid.json");
type B = { id: string; unit?: string; method?: string; only_if?: { method?: { unit: string; method: string }; missed?: string } };
const beats = lesson.beats as B[];

describe("the drone lesson's method alternatives", () => {
  it("three alternatives (worked example, analogy, error analysis) for each of P, D and I", () => {
    for (const u of ["p", "d", "i"]) {
      const methods = [...new Set(beats.filter((b) => b.unit === u).map((b) => b.method))];
      expect(methods, u).toEqual(["predict-observe-explain", "worked-example", "analogy", "error-analysis"]);
    }
  });

  it("every way the lesson can play passes the checker, the second try both ways", () => {
    const scenes = validateRegistry(dir("scenes"), readJson("concepts.json")).scenes;
    const r = validateBeats(lesson, { scenes, placeholders: ["final_error_m", "overshoot_m"] });
    expect(r.errors).toEqual([]);
    const paths = methodPaths(r.script!.beats).paths;
    expect(paths).toHaveLength(11); // the default, nine alternatives, and P's analogy path with the check missed
    expect(paths.map((p) => p.label)).toContain("unit p is taught by analogy, the learner missed p-an-check");
  });

  it("no path plays two analogies in a row: the spring follows the cruise-control analogy only after a missed check", () => {
    const scenes = validateRegistry(dir("scenes"), readJson("concepts.json")).scenes;
    const all = validateBeats(lesson, { scenes, placeholders: ["final_error_m", "overshoot_m"] }).script!.beats;
    for (const p of methodPaths(all).paths) {
      const ids = p.beats.map((b) => b.id);
      const cruise = ids.indexOf("p-analogy-map");
      const spring = ids.indexOf("p-sp-picture");
      if (spring >= 0) expect(ids.slice(cruise + 1, spring), p.label ?? "default").toEqual(["p-an-check", "p-an-check-reveal"]);
      if (!p.label?.includes("unit p is taught by analogy")) expect(ids, p.label ?? "default").not.toContain("p-an-check");
    }
  });

  it("the analogies have draft library entries with a mapping and where they break down", () => {
    for (const id of ["analogy.spring-pull", "analogy.shock-absorber", "analogy.crosswind-steering"]) {
      const a = readJson(`capabilities/${id}.json`);
      expect(a.review_status, id).toBe("draft");
      expect(a.mapping.length, id).toBeGreaterThan(1);
      expect(a.breaks_down.length, id).toBeGreaterThan(40);
    }
  });
});
