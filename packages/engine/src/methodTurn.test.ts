import { describe, expect, it } from "vitest";
import { createFakeDirector, createFakeRouter, methodPaths, TurnSession, type DirectorRequest } from "./index";
import { fixtureRegistry } from "./__fixtures__/registry";

// The method selector in a whole live turn (V1 part 3): the chosen method reaches the prompt's request,
// and the decision (method, rule, reason, move) is recorded in the session's teaching state.

describe("a live turn with the method selector", () => {
  it("passes the chosen method to the director and records the decision", async () => {
    const director = createFakeDirector("valid");
    const seen: DirectorRequest[] = [];
    const spy = { ...director, respond: (req: DirectorRequest, signal: AbortSignal) => (seen.push(req), director.respond(req, signal)) };
    const s = new TurnSession({ registry: fixtureRegistry().registry, director: spy, router: createFakeRouter(), state: { history: { posture: "learning", learner_level: "some_knowledge", entries: [] } }, concepts: ["mech.torque.static"], level: "L2" });
    await s.run({ text: "Why is it hard to hold?" }, () => {});
    expect(seen[0]!.method).toEqual({ id: "predict-observe-explain", why: "Some basis to predict from: predict, run it, explain." });
    expect(s.state.teaching?.method_log).toEqual([{ turn: 1, concept: "mech.torque.static", method: "predict-observe-explain", rule: "default", why: "Some basis to predict from: predict, run it, explain.", move: "explain", outcome: null }]);
  });

  it("a learner who said they are new gets a worked example: a probe is refused, the explain passes", async () => {
    const s = new TurnSession({ registry: fixtureRegistry().registry, director: createFakeDirector("valid"), router: createFakeRouter(), state: { history: { posture: "learning", learner_level: "true_beginner", entries: [] } }, concepts: ["mech.torque.static"], level: "L2" });
    const events: Array<{ type: string }> = [];
    await s.run({ text: "Why is it hard to hold?" }, (e) => events.push(e));
    expect(events.at(-1)!.type).toBe("turn.done"); // the fake director's move is "explain"
    expect(s.state.teaching?.method_log?.[0]).toMatchObject({ method: "worked-example", rule: "beginner" });
  });
});

describe("a lesson's method alternatives", () => {
  const b = (id: string, unit?: string, method?: string) => ({ id, kind: "explain", move: "explain", concepts: [], narration: [{ id: `${id}-1`, text: "x", actions: [] }], actions: [], ...(unit ? { unit, method } : {}) }) as never;
  it("every way the lesson can play: the default, and each alternative in its unit's place", () => {
    const r = methodPaths([b("a"), b("p1", "u", "predict-observe-explain"), b("p2", "u", "predict-observe-explain"), b("w1", "u", "worked-example"), b("z")]);
    expect(r.errors).toEqual([]);
    expect(r.paths.map((p) => [p.label, p.beats.map((x: { id: string }) => x.id)])).toEqual([
      [null, ["a", "p1", "p2", "z"]],
      ["unit u is taught by worked-example", ["a", "w1", "z"]],
    ]);
  });
  it("refuses a split unit, a method in two places, and a unit beat without a method", () => {
    const r = methodPaths([b("p1", "u", "predict-observe-explain"), b("x"), b("p2", "u", "predict-observe-explain"), b("n", "v")]);
    expect(r.errors.join("\n")).toMatch(/unit "u" is split/);
    expect(r.errors.join("\n")).toMatch(/a beat in unit "v" names its method/);
  });
});
