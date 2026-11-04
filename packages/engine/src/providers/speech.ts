import type { SttCandidate, TtsCandidate } from "@aili/schemas";

// Speech services behind one interface (V1 part 2, voice): text to speech with timings for the cue
// scheduler, and speech to text prompted with our terms. Provider, model and voice come from
// config/speech.json; the key is read from the environment variable it names, on the server only,
// and never printed or logged. `fetch` is injected so tests never reach a network.
//
// Request and response shapes follow each provider's published API reference as read on 2026-11-04
// (ElevenLabs /with-timestamps, Cartesia /tts/sse with add_timestamps, OpenAI /audio/speech and
// /audio/transcriptions, Deepgram /listen with keyterm, AssemblyAI /upload and /transcript with
// keyterms_prompt). None has been called yet: check each against the live API at the first run.

export interface WordTiming {
  word: string;
  /** Where the word starts in the text that was sent (the cue scheduler's progress index). */
  char_start: number;
  start_ms: number;
  end_ms: number;
}

export interface Synthesis {
  audio: Uint8Array;
  mime: string;
  /** Null when the service gives no timings (the cue scheduler then estimates). */
  words: WordTiming[] | null;
  characters: number;
}

export interface TextToSpeech {
  readonly provider: string;
  synthesize(text: string, voice: string, signal?: AbortSignal): Promise<Synthesis>;
}

export interface Transcript {
  text: string;
  /** Length of the audio, for metering. */
  seconds: number | null;
}

export interface SpeechToText {
  readonly provider: string;
  transcribe(audio: Uint8Array, mime: string, keyterms: readonly string[], signal?: AbortSignal): Promise<Transcript>;
}

export class SpeechError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
    message: string,
  ) {
    super(`${provider}: ${message}`);
  }
}

type Fetch = typeof fetch;
type Env = Record<string, string | undefined>;

function keyFrom(env: Env, name: string, provider: string): string {
  const key = env[name];
  if (!key) throw new SpeechError(provider, null, `no key: set ${name} in apps/web/.env.local`);
  return key;
}

async function ok(provider: string, res: Response): Promise<Response> {
  if (res.ok) return res;
  // The status only: a provider's error body can echo request details, so it is not passed on.
  throw new SpeechError(provider, res.status, `request failed with HTTP ${res.status}`);
}

const b64 = (s: string) => Uint8Array.from(Buffer.from(s, "base64"));

/** Words from per-character timings (ElevenLabs): each run of non-space characters is one word. */
export function wordsFromCharacters(chars: readonly string[], starts: readonly number[], ends: readonly number[]): WordTiming[] {
  const out: WordTiming[] = [];
  let i = 0;
  while (i < chars.length) {
    if (/\s/.test(chars[i]!)) {
      i++;
      continue;
    }
    const from = i;
    while (i < chars.length && !/\s/.test(chars[i]!)) i++;
    out.push({ word: chars.slice(from, i).join(""), char_start: from, start_ms: Math.round(starts[from]! * 1000), end_ms: Math.round(ends[i - 1]! * 1000) });
  }
  return out;
}

/** Word timings (Cartesia's parallel arrays, seconds) placed in the text by searching forward. */
export function wordsInText(text: string, words: readonly string[], starts: readonly number[], ends: readonly number[]): WordTiming[] {
  let from = 0;
  return words.map((w, k) => {
    const at = text.indexOf(w, from);
    const char_start = at >= 0 ? at : from;
    from = char_start + w.length;
    return { word: w, char_start, start_ms: Math.round(starts[k]! * 1000), end_ms: Math.round(ends[k]! * 1000) };
  });
}

/** A WAV file around raw 16-bit mono PCM (Cartesia's raw stream). */
export function wavFromPcm16(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Uint8Array.from(Buffer.concat([h, Buffer.from(pcm)]));
}

const CARTESIA_VERSION = "2024-11-13";
const CARTESIA_RATE = 24000;

/** The providers these adapters speak to; config/speech.json may name only these. */
export const TTS_PROVIDERS = ["elevenlabs", "cartesia", "openai"] as const;
export const STT_PROVIDERS = ["deepgram", "assemblyai", "openai"] as const;

export function createTextToSpeech(c: TtsCandidate, env: Env, fetchFn: Fetch = fetch): TextToSpeech {
  const key = () => keyFrom(env, c.api_key_env, c.provider);
  switch (c.provider) {
    case "elevenlabs":
      return {
        provider: c.provider,
        async synthesize(text, voice, signal) {
          const res = await ok(c.provider, await fetchFn(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps`, { method: "POST", headers: { "xi-api-key": key(), "content-type": "application/json" }, body: JSON.stringify({ text, model_id: c.model }), signal }));
          const j = (await res.json()) as { audio_base64: string; alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null };
          const a = j.alignment;
          return { audio: b64(j.audio_base64), mime: "audio/mpeg", words: a ? wordsFromCharacters(a.characters, a.character_start_times_seconds, a.character_end_times_seconds) : null, characters: text.length };
        },
      };
    case "cartesia":
      return {
        provider: c.provider,
        async synthesize(text, voice, signal) {
          const res = await ok(c.provider, await fetchFn("https://api.cartesia.ai/tts/sse", { method: "POST", headers: { "X-API-Key": key(), "Cartesia-Version": CARTESIA_VERSION, "content-type": "application/json" }, body: JSON.stringify({ model_id: c.model, transcript: text, voice: { mode: "id", id: voice }, output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: CARTESIA_RATE }, add_timestamps: true }), signal }));
          const chunks: Uint8Array[] = [];
          const words: string[] = [];
          const starts: number[] = [];
          const ends: number[] = [];
          for (const line of (await res.text()).split("\n")) {
            if (!line.startsWith("data:")) continue;
            const ev = JSON.parse(line.slice(5)) as { type?: string; data?: string; word_timestamps?: { words: string[]; start: number[]; end: number[] } };
            if (ev.type === "chunk" && ev.data) chunks.push(b64(ev.data));
            if (ev.type === "timestamps" && ev.word_timestamps) words.push(...ev.word_timestamps.words), starts.push(...ev.word_timestamps.start), ends.push(...ev.word_timestamps.end);
          }
          const pcm = Uint8Array.from(Buffer.concat(chunks.map((x) => Buffer.from(x))));
          return { audio: wavFromPcm16(pcm, CARTESIA_RATE), mime: "audio/wav", words: words.length ? wordsInText(text, words, starts, ends) : null, characters: text.length };
        },
      };
    case "openai":
      return {
        provider: c.provider,
        async synthesize(text, voice, signal) {
          const res = await ok(c.provider, await fetchFn("https://api.openai.com/v1/audio/speech", { method: "POST", headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" }, body: JSON.stringify({ model: c.model, voice, input: text, response_format: "mp3" }), signal }));
          // No timings from this endpoint: the cue scheduler would estimate (or a later alignment step).
          return { audio: new Uint8Array(await res.arrayBuffer()), mime: "audio/mpeg", words: null, characters: text.length };
        },
      };
    default:
      throw new SpeechError(c.provider, null, `no text-to-speech adapter for this provider (adapters: ${TTS_PROVIDERS.join(", ")})`);
  }
}

export function createSpeechToText(c: SttCandidate, env: Env, fetchFn: Fetch = fetch, pollMs = 1000): SpeechToText {
  const key = () => keyFrom(env, c.api_key_env, c.provider);
  switch (c.provider) {
    case "deepgram":
      return {
        provider: c.provider,
        async transcribe(audio, mime, keyterms, signal) {
          const q = new URLSearchParams({ model: c.model, smart_format: "true" });
          for (const t of keyterms) q.append("keyterm", t);
          const res = await ok(c.provider, await fetchFn(`https://api.deepgram.com/v1/listen?${q}`, { method: "POST", headers: { authorization: `Token ${key()}`, "content-type": mime }, body: new Blob([Buffer.from(audio)], { type: mime }), signal }));
          const j = (await res.json()) as { metadata?: { duration?: number }; results: { channels: Array<{ alternatives: Array<{ transcript: string }> }> } };
          return { text: j.results.channels[0]?.alternatives[0]?.transcript ?? "", seconds: j.metadata?.duration ?? null };
        },
      };
    case "assemblyai":
      return {
        provider: c.provider,
        async transcribe(audio, _mime, keyterms, signal) {
          const auth = { authorization: key() };
          const up = (await (await ok(c.provider, await fetchFn("https://api.assemblyai.com/v2/upload", { method: "POST", headers: auth, body: new Blob([Buffer.from(audio)]), signal }))).json()) as { upload_url: string };
          const job = (await (await ok(c.provider, await fetchFn("https://api.assemblyai.com/v2/transcript", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ audio_url: up.upload_url, speech_model: c.model, keyterms_prompt: keyterms }), signal }))).json()) as { id: string };
          for (;;) {
            const t = (await (await ok(c.provider, await fetchFn(`https://api.assemblyai.com/v2/transcript/${job.id}`, { headers: auth, signal }))).json()) as { status: string; text?: string; audio_duration?: number; error?: string };
            if (t.status === "completed") return { text: t.text ?? "", seconds: t.audio_duration ?? null };
            if (t.status === "error") throw new SpeechError(c.provider, null, "the transcription failed");
            await new Promise((r) => setTimeout(r, pollMs));
          }
        },
      };
    case "openai":
      return {
        provider: c.provider,
        async transcribe(audio, mime, keyterms, signal) {
          const form = new FormData();
          form.append("file", new Blob([Buffer.from(audio)], { type: mime }), mime === "audio/wav" ? "audio.wav" : "audio.mp3");
          form.append("model", c.model);
          // No key-term list here: a short prompt naming the terms is the documented way to bias it.
          if (keyterms.length) form.append("prompt", `Terms: ${keyterms.join(", ")}.`);
          const res = await ok(c.provider, await fetchFn("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${key()}` }, body: form, signal }));
          const j = (await res.json()) as { text: string };
          return { text: j.text, seconds: null };
        },
      };
    default:
      throw new SpeechError(c.provider, null, `no speech-to-text adapter for this provider (adapters: ${STT_PROVIDERS.join(", ")})`);
  }
}
