import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SpeechConfig } from "@aili/schemas";
import { createSpeechToText, createTextToSpeech, SpeechError, STT_PROVIDERS, TTS_PROVIDERS, wavFromPcm16, wordsFromCharacters, wordsInText } from "./speech";

// Speech services (V1 part 2): request shapes, parsing, and that a key is read by its variable's name
// and never echoed. A fake fetch stands in for every provider: nothing here reaches a network.

const config = SpeechConfig.parse(JSON.parse(readFileSync(new URL("../../../../config/speech.json", import.meta.url), "utf8")));
const tts = (p: string) => config.candidates.tts.find((c) => c.provider === p)!;
const stt = (p: string) => config.candidates.stt.find((c) => c.provider === p)!;
const KEY = "test-key-not-real";
const env = { AILI_ELEVENLABS_API_KEY: KEY, AILI_CARTESIA_API_KEY: KEY, AILI_OPENAI_API_KEY: KEY, AILI_DEEPGRAM_API_KEY: KEY, AILI_ASSEMBLYAI_API_KEY: KEY };

type Call = { url: string; init: RequestInit };
function fakeFetch(answers: Array<() => Response>) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return answers[Math.min(calls.length - 1, answers.length - 1)]!();
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (o: unknown, status = 200) => () => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

describe("speech config", () => {
  it("parses; the app still uses the browser's own speech; voices are empty until an account lists them", () => {
    expect(config.tts.provider).toBe("browser");
    expect(config.stt.provider).toBe("browser");
    expect(config.candidates.tts.map((c) => c.provider)).toEqual([...TTS_PROVIDERS]);
    expect(config.candidates.stt.map((c) => c.provider)).toEqual([...STT_PROVIDERS]);
    for (const c of config.candidates.tts) expect(c.voices).toEqual([]);
    expect(config.keyterms).toEqual(expect.arrayContaining(["Kp", "derivative", "newton-metres"]));
  });
  it("refuses a key value where a variable name belongs", () => {
    const bad = JSON.parse(JSON.stringify(config));
    bad.candidates.tts[0].api_key_env = "sk-live-abc123";
    expect(SpeechConfig.safeParse(bad).success).toBe(false);
  });
});

describe("timings", () => {
  it("per-character timings become words with their place in the text", () => {
    const chars = [..."Kp at 30"];
    const t = chars.map((_, i) => i * 0.1);
    expect(wordsFromCharacters(chars, t, t.map((x) => x + 0.1))).toEqual([
      { word: "Kp", char_start: 0, start_ms: 0, end_ms: 200 },
      { word: "at", char_start: 3, start_ms: 300, end_ms: 500 },
      { word: "30", char_start: 6, start_ms: 600, end_ms: 800 },
    ]);
  });
  it("word timings are placed in the text in order", () => {
    expect(wordsInText("the gap, the drone", ["the", "gap,", "the", "drone"], [0, 0.2, 0.5, 0.7], [0.1, 0.4, 0.6, 1]).map((w) => w.char_start)).toEqual([0, 4, 9, 13]);
  });
  it("raw PCM is wrapped as a WAV file", () => {
    const w = wavFromPcm16(new Uint8Array(4), 24000);
    expect(Buffer.from(w.slice(0, 4)).toString()).toBe("RIFF");
    expect(w.length).toBe(48);
  });
});

describe("text to speech", () => {
  it("ElevenLabs: the timestamps endpoint, the key in its header, words from the alignment", async () => {
    const { f, calls } = fakeFetch([json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: { characters: [..."Hi D"], character_start_times_seconds: [0, 0.1, 0.2, 0.3], character_end_times_seconds: [0.1, 0.2, 0.3, 0.4] } })]);
    const r = await createTextToSpeech(tts("elevenlabs"), env, f).synthesize("Hi D", "voice-1");
    expect(calls[0]!.url).toBe("https://api.elevenlabs.io/v1/text-to-speech/voice-1/with-timestamps");
    expect((calls[0]!.init.headers as Record<string, string>)["xi-api-key"]).toBe(KEY);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ text: "Hi D", model_id: "eleven_multilingual_v2" });
    expect(r.words!.map((w) => w.word)).toEqual(["Hi", "D"]);
    expect(Buffer.from(r.audio).toString()).toBe("mp3");
  });
  it("Cartesia: the SSE stream's chunks become one WAV, and its word timestamps are kept", async () => {
    const body = [`data: ${JSON.stringify({ type: "chunk", data: Buffer.from([1, 0, 2, 0]).toString("base64") })}`, `data: ${JSON.stringify({ type: "timestamps", word_timestamps: { words: ["Turn", "off", "D."], start: [0, 0.3, 0.5], end: [0.3, 0.5, 0.7] } })}`, `data: ${JSON.stringify({ type: "done" })}`].join("\n\n");
    const { f, calls } = fakeFetch([() => new Response(body)]);
    const r = await createTextToSpeech(tts("cartesia"), env, f).synthesize("Turn off D.", "uuid-1");
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent).toMatchObject({ model_id: "sonic-3", transcript: "Turn off D.", voice: { mode: "id", id: "uuid-1" }, add_timestamps: true });
    expect(r.mime).toBe("audio/wav");
    expect(r.audio.length).toBe(48);
    expect(r.words!.map((w) => w.char_start)).toEqual([0, 5, 9]);
  });
  it("OpenAI: speech without timings (the scheduler estimates)", async () => {
    const { f } = fakeFetch([() => new Response("mp3")]);
    const r = await createTextToSpeech(tts("openai"), env, f).synthesize("Hi", "voice-x");
    expect(r.words).toBeNull();
  });
  it("no key: says which variable to set; a failed request gives the status only, never the body", async () => {
    await expect(createTextToSpeech(tts("cartesia"), {}, fakeFetch([json({})]).f).synthesize("x", "v")).rejects.toThrow("no key: set AILI_CARTESIA_API_KEY in apps/web/.env.local");
    const err = await createTextToSpeech(tts("elevenlabs"), env, fakeFetch([json({ detail: `bad key ${KEY}` }, 401)]).f).synthesize("x", "v").catch((e) => e);
    expect(err).toBeInstanceOf(SpeechError);
    expect(String(err.message)).toBe("elevenlabs: request failed with HTTP 401");
  });
});

describe("speech to text", () => {
  const audio = new Uint8Array([1, 2, 3]);
  it("Deepgram: each key term as its own parameter", async () => {
    const { f, calls } = fakeFetch([json({ metadata: { duration: 1.5 }, results: { channels: [{ alternatives: [{ transcript: "turn off d" }] }] } })]);
    const r = await createSpeechToText(stt("deepgram"), env, f).transcribe(audio, "audio/wav", ["Kp", "newton-metres"]);
    expect(r).toEqual({ text: "turn off d", seconds: 1.5 });
    const q = new URL(calls[0]!.url).searchParams;
    expect(q.getAll("keyterm")).toEqual(["Kp", "newton-metres"]);
    expect(q.get("model")).toBe("nova-3");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Token ${KEY}`);
  });
  it("AssemblyAI: upload, a job with keyterms_prompt, then the finished transcript", async () => {
    const { f, calls } = fakeFetch([json({ upload_url: "https://x/u" }), json({ id: "j1" }), json({ status: "processing" }), json({ status: "completed", text: "set Kp to thirty", audio_duration: 2 })]);
    const r = await createSpeechToText(stt("assemblyai"), env, f, 0).transcribe(audio, "audio/wav", ["Kp"]);
    expect(r.text).toBe("set Kp to thirty");
    expect(JSON.parse(String(calls[1]!.init.body))).toMatchObject({ audio_url: "https://x/u", keyterms_prompt: ["Kp"] });
    expect(calls).toHaveLength(4);
  });
  it("OpenAI: the terms go in a short prompt", async () => {
    const { f, calls } = fakeFetch([json({ text: "what does the derivative do" })]);
    await createSpeechToText(stt("openai"), env, f).transcribe(audio, "audio/wav", ["derivative"]);
    expect((calls[0]!.init.body as FormData).get("prompt")).toBe("Terms: derivative.");
  });
});
