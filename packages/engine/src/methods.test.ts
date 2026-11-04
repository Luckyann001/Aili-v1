import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LearnerEvidence, type Attempt } from "@aili/schemas";
import { evidenceFromTeaching, FAST_MS, logOutcomes, mastered, methodMoveError, selectMethod, validateTemplates } from "./methods";

// The method selector (V1 part 3): the six templates, and the first rules as a pure function.

const raw = JSON.parse(readFileSync(new URL("../../../content/methods/templates.json", import.meta.url), "utf8"));
const C = "ctl.proportional";
const NOW = "2026-11-04T10:00:00Z";
const at = (iso: string, o: Partial<Attempt> = {}): Attempt => ({ source: "observed", at: iso, concept: C, kind: "check", correct: true, ms_to_answer: 20000, hints: 0, session: "s1", ...o });
const ev = (o: Partial<LearnerEvidence> = {}) => LearnerEvidence.parse(o);
const pick = (e: LearnerEvidence, session = "s1") => selectMethod(e, C, NOW, session);

describe("the six templates", () => {
  it("validate: each method once, moves that fit, pacing, a checkpoint", () => {
    const r = validateTemplates(raw);
    expect(r.errors).toEqual([]);
    expect(r.templates.map((t) => t.id).sort()).toEqual(["analogy", "error-analysis", "predict-observe-explain", "retrieval-teach-back", "self-explanation", "worked-example"]);
  });
  it("refuse two questions in a row, a missing checkpoint, a lost commit and a missing method", () => {
    const broken = structuredClone(raw);
    const poe = broken.templates.find((t: { id: string }) => t.id === "predict-observe-explain");
    poe.steps.splice(3, 2); // drop observe and explain: the transfer check follows the commit's probe directly
    broken.templates.find((t: { id: string }) => t.id === "analogy").steps.pop();
    broken.templates = broken.templates.filter((t: { id: string }) => t.id !== "worked-example");
    const errors = validateTemplates(broken).errors.join("\n");
    expect(errors).toMatch(/predict-observe-explain.transfer: a second question before anything was given back/);
    expect(errors).toMatch(/analogy: no checkpoint/);
    expect(errors).toMatch(/worked-example: missing/);
  });
});

describe("the first rules", () => {
  it("a true beginner (who said so) with nothing on this idea: a worked example; no level said is not a beginner", () => {
    expect(pick(ev({ said: [{ source: "said", at: NOW, level: "beginner" }] }))).toMatchObject({ method: "worked-example", rule: "beginner" });
    expect(pick(ev())).toMatchObject({ method: "predict-observe-explain", rule: "default" });
  });
  it("some knowledge: predict, observe, explain", () => {
    expect(pick(ev({ said: [{ source: "said", at: NOW, level: "some_knowledge" }] }))).toMatchObject({ method: "predict-observe-explain", rule: "default" });
  });
  it("two wrong answers in a row on one idea: switch away from the method that was used", () => {
    const e = ev({ observed: [at("2026-11-04T09:00:00Z", { correct: false, method: "predict-observe-explain" }), at("2026-11-04T09:05:00Z", { correct: false, method: "predict-observe-explain" })] });
    expect(pick(e)).toMatchObject({ method: "analogy", rule: "two-wrong" });
  });
  it("…and never to a method already found not to help with it", () => {
    const e = ev({ observed: [at("2026-11-04T09:00:00Z", { correct: false, method: "predict-observe-explain" }), at("2026-11-04T09:05:00Z", { correct: false, method: "predict-observe-explain" })], inferred: [{ source: "inferred", at: NOW, concept: C, method: "analogy", helped: false, why: "two wrong after it" }] });
    expect(pick(e).method).toBe("worked-example");
  });
  it("the same mistake twice: error analysis", () => {
    const e = ev({ observed: [at("2026-11-04T09:00:00Z", { correct: false, misconception: "P alone reaches the target" }), at("2026-11-04T09:03:00Z"), at("2026-11-04T09:05:00Z", { correct: false, misconception: "P alone reaches the target" })] });
    expect(pick(e)).toMatchObject({ method: "error-analysis", rule: "same-mistake" });
  });
  it("right but maybe a guess (said low confidence): self-explanation", () => {
    const e = ev({ observed: [at("2026-11-04T09:00:00Z")], said: [{ source: "said", at: NOW, confidence: { concept: C, level: "low" } }] });
    expect(pick(e)).toMatchObject({ method: "self-explanation", rule: "maybe-guessing" });
  });
  it("fast and right twice, without hints: a transfer challenge", () => {
    const fast = { ms_to_answer: FAST_MS - 1 };
    const e = ev({ observed: [at("2026-11-04T09:00:00Z", fast), at("2026-11-04T09:01:00Z", fast)] });
    expect(pick(e)).toMatchObject({ method: "predict-observe-explain", transfer: true, rule: "fast-correct" });
    expect(pick(ev({ observed: [at("2026-11-04T09:00:00Z", fast), at("2026-11-04T09:01:00Z", { ...fast, hints: 1 })] })).transfer).toBe(false);
  });
  it("returning after days, in a new session: retrieval first, then teach-back", () => {
    const e = ev({ observed: [at("2026-11-01T09:00:00Z", { session: "s0" })] });
    expect(pick(e, "s2")).toMatchObject({ method: "retrieval-teach-back", rule: "returning", why: "Back after 3 days: recall first, then teach it back." });
    expect(pick(e, "s0").rule).not.toBe("returning"); // the same session
  });
  it("said it's frustrating: an analogy", () => {
    expect(pick(ev({ observed: [at("2026-11-04T09:00:00Z")], said: [{ source: "said", at: NOW, frustrated: true }] }))).toMatchObject({ method: "analogy", rule: "confused" });
  });
  it("never a learning style: the evidence has no field for one", () => {
    expect(LearnerEvidence.safeParse({ said: [{ source: "said", at: NOW, learning_style: "visual" }] }).success).toBe(false);
  });
});

describe("mastery", () => {
  it("two correct transfer answers in separate sessions; one session is not enough", () => {
    const t = (s: string) => at("2026-11-04T09:00:00Z", { kind: "transfer", session: s });
    expect(mastered(ev({ observed: [t("s1"), t("s1")] }), C)).toBe(false);
    expect(mastered(ev({ observed: [t("s1"), t("s2")] }), C)).toBe(true);
    expect(mastered(ev({ observed: [t("s1"), at("2026-11-04T09:00:00Z", { kind: "check", session: "s2" })] }), C)).toBe(false);
  });
});

describe("the selector in live turns", () => {
  it("a move must fit the method; a safety turn never fails on the method", () => {
    expect(methodMoveError("probe", "worked-example", false)).toBe('move "probe" does not fit the teaching method chosen for this turn, worked-example (allowed: explain, review, assign, answer, hold)');
    expect(methodMoveError("probe", "worked-example", true)).toBeNull();
    expect(methodMoveError("explain", "worked-example", false)).toBeNull();
  });
  it("the session's evidence comes from predictions with an outcome, and the level the learner gave", () => {
    const t = { predictions: [{ id: "p1", concept: C, turn: 2, choices: [], guess: "x", status: "revealed", outcome: "not_as_predicted" }, { id: "p2", concept: C, turn: 3, choices: [], guess: null, status: "open" }], open_items: [], waivers: [], analogies_used: [], safety_acks: [], pending_teach_back: null, evidence: [], debate: { active: false, rounds: 0 } } as never;
    const e = evidenceFromTeaching(t, "true_beginner", "s1", NOW);
    expect(e.observed.map((a) => a.correct)).toEqual([false]);
    expect(e.said).toEqual([{ source: "said", at: NOW, level: "beginner" }]);
  });
  it("a decision's outcome is filled in once a later prediction on its concept resolves", () => {
    const t = { predictions: [{ id: "p1", concept: C, turn: 2, choices: [], guess: "x", status: "revealed", outcome: "as_predicted" }] } as never;
    const log = [{ turn: 2, concept: C, method: "predict-observe-explain" as const, rule: "default", why: "…", move: "probe", outcome: null }, { turn: 3, concept: C, method: "analogy" as const, rule: "default", why: "…", move: "explain", outcome: null }];
    expect(logOutcomes(log, t).map((d) => d.outcome)).toEqual(["correct", null]);
  });
});
