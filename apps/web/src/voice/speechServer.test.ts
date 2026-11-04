import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSynthesis, handleSpeech, handleSpeechInfo, resetSpeechState, type SpeechDeps } from "./speechServer";

// /api/speech (V1 part 2): the configured voice (the browser's today), the silent fake for tests,
// prepared lines synthesized once, and each session's limit on synthesized voice.

const post = (body: object) => new Request("http://x/api/speech", { method: "POST", body: JSON.stringify(body) });
const LINE = "D, for derivative, watches how fast the drone is moving.";

describe("/api/speech", () => {
  beforeEach(() => {
    process.env.AILI_SPEECH_CACHE_DIR = mkdtempSync(join(tmpdir(), "aili-speech-"));
    resetSpeechState();
  });

  it("today the configured voice is the browser's: the page is told so, and there is nothing to synthesize", async () => {
    expect(await handleSpeechInfo(new Request("http://x/api/speech")).json()).toEqual({ provider: "browser", session_limit_seconds: 600 });
    expect((await handleSpeech(post({ text: LINE, kind: "live", session_id: "session-1" }))).status).toBe(404);
  });

  it("the fake: silent audio as long as the line, each word placed in the text", () => {
    const s = fakeSynthesis(LINE);
    expect(s.mime).toBe("audio/wav");
    expect(s.words!.map((w) => w.word).slice(0, 3)).toEqual(["D,", "for", "derivative,"]);
    expect(s.words![2]!.char_start).toBe(LINE.indexOf("derivative"));
    expect(s.words!.at(-1)!.end_ms).toBeGreaterThan(s.words![0]!.start_ms);
  });

  it("a prepared line is synthesized once, then served from the cache; a live reply each time", async () => {
    const deps: SpeechDeps = { synthesize: vi.fn(async (_p: string, t: string) => fakeSynthesis(t)) };
    const ask = (kind: string) => handleSpeech(post({ text: LINE, kind, session_id: "session-2" }), deps, "fake").then((r) => r.json());
    expect((await ask("prepared")).cached).toBe(false);
    expect((await ask("prepared")).cached).toBe(true);
    await ask("live");
    await ask("live");
    expect(deps.synthesize).toHaveBeenCalledTimes(3);
  });

  it("past the session's limit: refused, so the page uses the browser's voice; cached lines still play", async () => {
    const long = { synthesize: async () => ({ ...fakeSynthesis("x"), words: [{ word: "x", char_start: 0, start_ms: 0, end_ms: 601_000 }] }) };
    expect((await handleSpeech(post({ text: "A long live reply.", kind: "live", session_id: "session-3" }), long, "fake")).status).toBe(200);
    expect(await (await handleSpeech(post({ text: "Another.", kind: "live", session_id: "session-3" }), long, "fake")).json()).toEqual({ reason: "session-limit" });
    // Another session is not affected.
    expect((await handleSpeech(post({ text: "Another.", kind: "live", session_id: "session-4" }), long, "fake")).status).toBe(200);
  });

  it("a provider failure gives the reason only; bad input is refused", async () => {
    const failing = { synthesize: async () => Promise.reject(new Error("401 key sk-secret")) };
    const r = await handleSpeech(post({ text: LINE, kind: "live", session_id: "session-5" }), failing, "fake");
    expect(r.status).toBe(502);
    expect(JSON.stringify(await r.json())).not.toContain("sk-secret");
    expect((await handleSpeech(post({ text: "", kind: "live", session_id: "session-5" }), failing, "fake")).status).toBe(400);
    expect((await handleSpeech(post({ text: "x".repeat(601), kind: "live", session_id: "session-5" }), failing, "fake")).status).toBe(400);
  });
});
