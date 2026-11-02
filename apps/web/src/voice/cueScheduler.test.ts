import { afterEach, describe, expect, it, vi } from "vitest";
import { cueIndex, END, estimatedIndex, scheduleCues } from "./cueScheduler";
import { estimateMs, speakSegment } from "./speech";

// The cue scheduler (V1 slice 2): cues fire on their word, in order, once; anything still waiting fires
// as the sentence ends; after an interrupt nothing more fires.

describe("cue scheduler", () => {
  it("finds a cue word as a whole word, ignoring case", () => {
    expect(cueIndex("Watch the gust push it down.", "gust")).toBe(10);
    expect(cueIndex("Watch the gust push it down.", "GUST")).toBe(10);
    expect(cueIndex("The bigger the gap, the harder it pushes.", "push")).toBe(-1); // "pushes" is another word
    expect(cueIndex("Now the car becomes the drone: the set speed", "drone")).toBe(24);
  });

  it("fires each cue once, in sentence order, as progress reaches it; the end fires the rest", () => {
    const fired: string[] = [];
    const p = scheduleCues([
      { at: 20, fire: () => fired.push("late") },
      { at: 0, fire: () => fired.push("start") },
      { at: 10, fire: () => fired.push("mid") },
    ]);
    p(0);
    expect(fired).toEqual(["start"]);
    p(12);
    p(12);
    expect(fired).toEqual(["start", "mid"]);
    p(END);
    p(END);
    expect(fired).toEqual(["start", "mid", "late"]);
  });

  it("the estimate runs through the text at a steady rate", () => {
    expect(estimatedIndex("abcdefghij", 0, 1000)).toBe(0);
    expect(estimatedIndex("abcdefghij", 500, 1000)).toBe(5);
    expect(estimatedIndex("abcdefghij", 5000, 1000)).toBe(10);
  });
});

describe("speakSegment reports progress", () => {
  afterEach(() => vi.useRealTimers());

  it("muted: the estimate moves through the text, then the end, then onDone", () => {
    vi.useFakeTimers();
    const text = "Watch the gust push it down. It climbs back on its own.";
    const seen: number[] = [];
    const done = vi.fn();
    speakSegment(text, { muted: true, lang: "en-US", onDone: done, onProgress: (i) => seen.push(i) });
    expect(seen).toEqual([0]);
    vi.advanceTimersByTime(estimateMs(text) / 2);
    expect(seen.at(-1)).toBeGreaterThan(text.length / 3);
    expect(seen.at(-1)).toBeLessThan(text.length);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(estimateMs(text));
    expect(seen.at(-1)).toBe(END);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("cancelled (an interrupt): nothing more is reported, and onDone never runs", () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const done = vi.fn();
    const cancel = speakSegment("Watch the gust push it down.", { muted: true, lang: "en-US", onDone: done, onProgress: (i) => seen.push(i) });
    vi.advanceTimersByTime(300);
    const before = seen.length;
    cancel();
    vi.advanceTimersByTime(10_000);
    expect(seen.length).toBe(before);
    expect(seen).not.toContain(END);
    expect(done).not.toHaveBeenCalled();
  });
});
