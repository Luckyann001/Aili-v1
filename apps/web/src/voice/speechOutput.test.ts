import { describe, expect, it } from "vitest";
import { FALLBACK_NOTE, progressAt, stepDown } from "./speechOutput";

// Where Aili's voice comes from (V1 part 2): provider → browser → text, each step said plainly; the
// provider's word timings drive the cue scheduler, and an estimate stands in when there are none.

describe("the voice's fallback chain", () => {
  it("provider → browser (saying why) → text", () => {
    expect(stepDown("provider", "provider", true)).toEqual({ mode: "browser", note: FALLBACK_NOTE.provider });
    expect(stepDown("provider", "limit", true)).toEqual({ mode: "browser", note: FALLBACK_NOTE.limit });
    expect(stepDown("provider", "provider", false)).toEqual({ mode: "text", note: FALLBACK_NOTE.text });
    expect(stepDown("browser", "provider", true)).toEqual({ mode: "text", note: FALLBACK_NOTE.text });
  });
  it("the notes say what changed, in plain words", () => {
    expect(FALLBACK_NOTE.provider).toMatch(/browser's voice/);
    expect(FALLBACK_NOTE.limit).toMatch(/used up/);
    expect(FALLBACK_NOTE.text).toMatch(/captions/);
  });
});

describe("progress through a line", () => {
  const text = "Turn off D now.";
  const words = [
    { char_start: 0, start_ms: 0 },
    { char_start: 5, start_ms: 300 },
    { char_start: 9, start_ms: 600 },
    { char_start: 11, start_ms: 800 },
  ];
  it("from the word timings: the last word that has started", () => {
    expect(progressAt(text, words, 0, 1000)).toBe(0);
    expect(progressAt(text, words, 650, 1000)).toBe(9);
    expect(progressAt(text, words, 5000, 1000)).toBe(11);
  });
  it("without timings: the estimate from the audio's own clock", () => {
    expect(progressAt(text, null, 500, 1000)).toBe(7);
  });
});
