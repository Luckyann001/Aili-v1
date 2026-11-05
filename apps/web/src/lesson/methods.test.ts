import { beforeEach, describe, expect, it } from "vitest";
import { lessonReducer, initialLesson, nextBeat, type BeatDef, type LessonEvent, type LessonState } from "./runner";

// The method selector in the prepared lessons (V1 part 3): a unit's alternative is played when chosen,
// skipped otherwise, and every decision is recorded with its outcome.

const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, addEventListener() {}, removeEventListener() {} };

const beat = (id: string, o: Partial<BeatDef> = {}): BeatDef => ({ id, kind: "explain", narration: [{ id: `${id}-1`, text: "x" }], ...o });
const BEATS: BeatDef[] = [
  beat("intro"),
  beat("poe-probe", { kind: "probe", unit: "gap", method: "predict-observe-explain", concepts: ["ctl.proportional"], actions: [{ type: "show_choices", choices: [{ id: "below", label: "Below" }, { id: "not-sure", label: "Not sure" }] }] }),
  beat("poe-reveal", { kind: "reveal", unit: "gap", method: "predict-observe-explain", feedback: { about: "poe-probe", correct_choice: "below", correct: "Yes.", incorrect: "No.", unsure: "Fine." } }),
  beat("worked", { unit: "gap", method: "worked-example" }),
  beat("end"),
];
const run = (events: LessonEvent[], from: LessonState = initialLesson) => events.reduce((s, e) => lessonReducer(BEATS, s, e), from);
const ended = (s: LessonState): LessonEvent => ({ type: "beatEnded", rev: s.rev, beatIndex: s.beatIndex });

describe("method alternatives in a lesson", () => {
  it("by default the unit's first method plays, and its alternative is skipped", () => {
    expect(nextBeat(BEATS, 2, {})).toBe(4);
    let s = run([{ type: "start" }]);
    s = run([ended(s)], s);
    expect(BEATS[s.beatIndex]!.id).toBe("poe-probe");
  });
  it("when the selector chooses the alternative, the unit's first beat goes to it, and the default's beats are skipped", () => {
    let s = run([{ type: "start" }]);
    s = run([ended(s)], s);
    s = run([{ type: "chooseMethod", rev: s.rev, unit: "gap", method: "worked-example" }], s);
    expect(BEATS[s.beatIndex]!.id).toBe("worked");
    s = run([ended(s)], s);
    expect(BEATS[s.beatIndex]!.id).toBe("end");
  });
  it("a unit's method is chosen once per run; a stale choice is ignored", () => {
    let s = run([{ type: "start" }]);
    s = run([ended(s)], s);
    expect(run([{ type: "chooseMethod", rev: s.rev - 1, unit: "gap", method: "worked-example" }], s)).toBe(s);
    s = run([{ type: "chooseMethod", rev: s.rev, unit: "gap", method: "predict-observe-explain" }], s);
    expect(run([{ type: "chooseMethod", rev: s.rev, unit: "gap", method: "worked-example" }], s)).toBe(s);
  });
});

describe("the decision log on this device", () => {
  beforeEach(() => store.clear());
  it("records the choice, what was played (the default when the lesson has no beats for it), and the outcome", async () => {
    const { decide, recordAnswer, loadDecisions, loadEvidence } = await import("./methodLog");
    const d = decide("test-lesson", BEATS.filter((b) => b.method !== "worked-example"), "gap", "2026-11-04T10:00:00Z");
    expect(d).toMatchObject({ unit: "gap", concept: "ctl.proportional", method: "predict-observe-explain", played: "predict-observe-explain", rule: "default", outcome: null });
    recordAnswer("test-lesson", BEATS, BEATS[1]!, "below", 4200, "2026-11-04T10:00:05Z");
    expect(loadDecisions()[0]!.outcome).toBe("correct");
    expect(loadEvidence().observed[0]).toMatchObject({ source: "observed", concept: "ctl.proportional", kind: "prediction", correct: true, ms_to_answer: 4200, method: "predict-observe-explain" });
    recordAnswer("test-lesson", BEATS, BEATS[1]!, "not-sure", 1000);
    expect(loadDecisions()[0]!.outcome).toBe("unsure");
  });
});

describe("a second try after a missed question", () => {
  const Q: BeatDef[] = [
    beat("ask", { kind: "check", actions: [{ type: "show_choices", choices: [{ id: "below", label: "Below" }, { id: "not-sure", label: "Not sure" }] }] }),
    beat("tell", { kind: "reveal", feedback: { about: "ask", correct_choice: "below", correct: "Yes.", incorrect: "No.", unsure: "Fine." } }),
    beat("again", { only_if: { missed: "ask" } }),
    beat("end"),
  ];
  it("plays only when the answer was wrong or Not sure", () => {
    expect(nextBeat(Q, 1, {}, { ask: "below" })).toBe(3);
    expect(nextBeat(Q, 1, {}, { ask: "not-sure" })).toBe(2);
  });
});
