import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ModuleMap, Quiz } from "@aili/schemas";
import { dueToday, mapProgress, nextReview, scoreQuiz } from "./platform";

// Platform basics (V1 part 5): quiz, spaced review and the module map.

const read = (rel: string) => JSON.parse(readFileSync(new URL(`../../../content/${rel}`, import.meta.url), "utf8"));
const quiz = Quiz.parse(read("robotics/quizzes/drone-pid.json"));
const map = ModuleMap.parse(read("modules.json"));

describe("the drone lesson's quiz", () => {
  it("parses: every question offers Not sure, and its answer is one of its choices", () => {
    expect(quiz.questions).toHaveLength(4);
    expect(Quiz.safeParse({ ...quiz, questions: quiz.questions.map((q) => ({ ...q, correct: "nope" })) }).success).toBe(false);
  });
  it("scores: right answers count; Not sure and blanks do not", () => {
    expect(scoreQuiz(quiz, { "p-settles": "below", "d-pushes": "speed", "i-wind": "not-sure" })).toEqual({ correct: 2, total: 4, byConcept: { "ctl.steady-state-error": true, "ctl.derivative": true, "ctl.integral": false, "ctl.proportional": false } });
  });
  it("its concepts are real ones from the concept graph", () => {
    const ids = new Set(read("robotics/concepts.json").map((c: { id: string }) => c.id));
    for (const q of quiz.questions) expect(ids.has(q.concept), q.concept).toBe(true);
  });
});

describe("spaced review", () => {
  it("right doubles the interval up to 30 days; wrong comes back tomorrow", () => {
    const a = nextReview(null, "ctl.integral", true, "2026-11-05");
    expect(a).toEqual({ concept: "ctl.integral", interval_days: 1, due_on: "2026-11-06" });
    const b = nextReview(a, "ctl.integral", true, "2026-11-06");
    expect(b).toEqual({ concept: "ctl.integral", interval_days: 2, due_on: "2026-11-08" });
    expect(nextReview({ ...b, interval_days: 20 }, "ctl.integral", true, "2026-11-06").interval_days).toBe(30);
    expect(nextReview(b, "ctl.integral", false, "2026-11-08")).toEqual({ concept: "ctl.integral", interval_days: 1, due_on: "2026-11-09" });
  });
  it("due today: today's and overdue items, oldest first", () => {
    const items = [{ concept: "b", due_on: "2026-11-05", interval_days: 1 }, { concept: "a", due_on: "2026-11-01", interval_days: 2 }, { concept: "c", due_on: "2026-11-09", interval_days: 4 }];
    expect(dueToday(items, "2026-11-05").map((i) => i.concept)).toEqual(["a", "b"]);
  });
});

describe("the module map", () => {
  it("three modules; lessons Aili has are linked, the rest say coming", () => {
    const m = mapProgress(map, { "drone-pid": "started" });
    expect(m.map((x) => x.title)).toEqual(["Feedback control and PID", "Torque, motors and actuators", "How robots learn"]);
    expect(m[0]!.lessons.map((l) => l.state)).toEqual(["coming", "started", "started", "started", "coming", "coming", "coming", "coming", "coming"]);
    expect(m[1]!.lessons[0]!.state).toBe("not started");
  });
});
