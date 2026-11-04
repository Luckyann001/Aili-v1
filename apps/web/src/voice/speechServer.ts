import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createTextToSpeech, type Synthesis, type WordTiming } from "@aili/engine";
import { SpeechConfig } from "@aili/schemas";
import { z } from "zod";
import speechJson from "../../../../config/speech.json";
import { FAKE_DIRECTOR } from "../turn/flags";
import { estimateMs } from "./speech";

// GET/POST /api/speech (V1 part 2, voice): Aili's voice from a speech provider, behind config.
// - The provider is config/speech.json → tts ("browser" today: the page then uses the browser's voice).
// - A silent FAKE voice with even word timings, for tests only: in a test build (the fake-director
//   flag) with the cookie aili-e2e-speech=fake. Never in production.
// - Prepared lines are synthesized once and cached (memory, and .speech-cache/ on disk where it can
//   write); live replies are synthesized each time and count toward the session's voice limit.
// - Past the session's limit, or on any provider failure, the page falls back to the browser's voice.
// The key is read on the server by the variable name in config; never sent to the page or logged.

const config = SpeechConfig.parse(speechJson);
const MAX_CHARS = 600;
const Body = z.object({ text: z.string().min(1).max(MAX_CHARS), kind: z.enum(["prepared", "live"]), session_id: z.string().min(8).max(64) }).strict();

export const fakeRequested = (request: Request) => FAKE_DIRECTOR && /(?:^|;\s*)aili-e2e-speech=fake(?:;|$)/.test(request.headers.get("cookie") ?? "");

/** Which voice the page gets: the fake (tests), the configured provider, or "browser". */
export function providerFor(request: Request): string {
  return fakeRequested(request) ? "fake" : config.tts.provider;
}

/** A silent WAV as long as the line would take to say, with each word at its share of the time. */
export function fakeSynthesis(text: string): Synthesis {
  const ms = estimateMs(text);
  const rate = 8000;
  const samples = Math.round((ms / 1000) * rate);
  const pcm = Buffer.alloc(samples * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  const words: WordTiming[] = [...text.matchAll(/\S+/g)].map((m) => {
    const start = Math.round((m.index / text.length) * ms);
    return { word: m[0], char_start: m.index, start_ms: start, end_ms: Math.round(((m.index + m[0].length) / text.length) * ms) };
  });
  return { audio: Uint8Array.from(Buffer.concat([h, pcm])), mime: "audio/wav", words, characters: text.length };
}

/** Seconds a synthesis lasts: its last word's end, or the estimate. */
const secondsOf = (s: Synthesis, text: string) => (s.words?.length ? s.words.at(-1)!.end_ms : estimateMs(text)) / 1000;

const memory = new Map<string, Synthesis>();
/** Where prepared lines are kept (git-ignored); tests point it at a temporary folder. */
const cacheDir = () => process.env.AILI_SPEECH_CACHE_DIR ?? join(process.cwd(), ".speech-cache");
const cacheKey = (provider: string, text: string) => createHash("sha256").update(`${provider}|${config.tts.model ?? ""}|${config.tts.voice ?? ""}|${text}`).digest("hex");

function cached(key: string): Synthesis | null {
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const j = JSON.parse(readFileSync(join(cacheDir(), `${key}.json`), "utf8")) as { audio: string; mime: string; words: WordTiming[] | null; characters: number };
    const s = { ...j, audio: Uint8Array.from(Buffer.from(j.audio, "base64")) };
    memory.set(key, s);
    return s;
  } catch {
    return null;
  }
}

function store(key: string, s: Synthesis) {
  memory.set(key, s);
  try {
    mkdirSync(cacheDir(), { recursive: true });
    writeFileSync(join(cacheDir(), `${key}.json`), JSON.stringify({ ...s, audio: Buffer.from(s.audio).toString("base64") }));
  } catch {
    // A host with a read-only disk keeps the memory copy only.
  }
}

/** Seconds of synthesized (not cached) voice each session has used. */
const used = new Map<string, number>();

export interface SpeechDeps {
  synthesize: (provider: string, text: string) => Promise<Synthesis>;
}

export const realDeps: SpeechDeps = {
  synthesize: async (provider, text) => {
    if (provider === "fake") return fakeSynthesis(text);
    const candidate = config.candidates.tts.find((c) => c.provider === provider && c.model === config.tts.model);
    if (!candidate || !config.tts.voice) throw new Error("the configured voice is not one of the candidates");
    return createTextToSpeech(candidate, process.env).synthesize(text, config.tts.voice);
  },
};

export function handleSpeechInfo(request: Request): Response {
  return Response.json({ provider: providerFor(request), session_limit_seconds: config.session_limit_seconds });
}

export async function handleSpeech(request: Request, deps: SpeechDeps = realDeps, provider = providerFor(request)): Promise<Response> {
  if (provider === "browser") return Response.json({ reason: "browser" }, { status: 404 });
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return Response.json({ reason: "bad-request" }, { status: 400 });
  }
  const key = cacheKey(provider, body.text);
  const hit = body.kind === "prepared" ? cached(key) : null;
  if (hit) return Response.json(wire(hit, provider, true));
  const spent = used.get(body.session_id) ?? 0;
  if (spent >= config.session_limit_seconds) return Response.json({ reason: "session-limit" }, { status: 429 });
  let s: Synthesis;
  try {
    s = await deps.synthesize(provider, body.text);
  } catch {
    // The reason only: a provider's error can carry request details.
    return Response.json({ reason: "provider" }, { status: 502 });
  }
  used.set(body.session_id, spent + secondsOf(s, body.text));
  if (body.kind === "prepared") store(key, s);
  return Response.json(wire(s, provider, false));
}

const wire = (s: Synthesis, provider: string, fromCache: boolean) => ({ audio_base64: Buffer.from(s.audio).toString("base64"), mime: s.mime, words: s.words, provider, cached: fromCache });

/** For tests: forget the cache and the sessions' use. */
export function resetSpeechState() {
  memory.clear();
  used.clear();
}
