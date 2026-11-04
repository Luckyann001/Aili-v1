import { END, estimatedIndex, type Progress } from "./cueScheduler";
import { useVoice } from "./store";

// Where Aili's voice comes from (V1 part 2, voice-first), in order: a speech provider (behind
// /api/speech, from config), the browser's own voice, then text only (captions). Each step down is
// said plainly, once. The provider's word timings drive the cue scheduler; without them it estimates.

export type OutputMode = "provider" | "browser" | "text";

export interface WordAt {
  char_start: number;
  start_ms: number;
}

/** Where a line's progress is at `ms` into its audio: the last word that has started, or the estimate. */
export function progressAt(text: string, words: readonly WordAt[] | null, ms: number, durationMs: number): number {
  if (!words?.length) return estimatedIndex(text, ms, durationMs);
  let at = 0;
  for (const w of words) if (w.start_ms <= ms) at = w.char_start;
  return at;
}

/** Why the voice stepped down, said in plain words. */
export const FALLBACK_NOTE = {
  provider: "Aili's voice isn't available right now, so you'll hear your browser's voice instead.",
  limit: "This session's time with Aili's voice is used up, so you'll hear your browser's voice instead.",
  text: "Voice isn't available here, so Aili's words are in the captions only.",
} as const;

/** The next mode down the chain after a failure, and what to tell the learner. */
export function stepDown(from: OutputMode, reason: "provider" | "limit", browserVoice: boolean): { mode: OutputMode; note: string } {
  if (from === "provider" && browserVoice) return { mode: "browser", note: reason === "limit" ? FALLBACK_NOTE.limit : FALLBACK_NOTE.provider };
  return { mode: "text", note: FALLBACK_NOTE.text };
}

const SESSION_ID = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s-${Math.random().toString(36).slice(2, 12)}-${Date.now().toString(36)}`;

let mode: OutputMode = "browser";
let detected: Promise<void> | null = null;

/** The page's voice: asks /api/speech once which voice to use (the browser's unless configured). */
export function detectOutput(browserVoice: boolean): Promise<void> {
  if (!browserVoice) mode = "text";
  detected ??= fetch("/api/speech")
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { provider?: string } | null) => {
      if (j?.provider && j.provider !== "browser") mode = "provider";
    })
    .catch(() => {});
  return detected;
}

export const outputMode = () => mode;

/** Steps down the chain and says why (once per step). */
export function fallBack(reason: "provider" | "limit", browserVoice: boolean) {
  const next = stepDown(mode, reason, browserVoice);
  if (next.mode === mode) return;
  mode = next.mode;
  useVoice.getState().setHint({ text: next.note, kind: "info" });
}

/** Prepared lines' audio, kept for the page's life (the server caches them too). */
const cache = new Map<string, Promise<Fetched>>();
interface Fetched {
  url: string;
  words: WordAt[] | null;
}
type Failure = { failed: "provider" | "limit" };

async function fetchLine(text: string, kind: "prepared" | "live"): Promise<Fetched | Failure> {
  const res = await fetch("/api/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, kind, session_id: SESSION_ID }) }).catch(() => null);
  if (!res?.ok) return { failed: res?.status === 429 ? "limit" : "provider" };
  const j = (await res.json()) as { audio_base64: string; mime: string; words: WordAt[] | null };
  const bytes = Uint8Array.from(atob(j.audio_base64), (c) => c.charCodeAt(0));
  return { url: URL.createObjectURL(new Blob([bytes], { type: j.mime })), words: j.words };
}

function lineAudio(text: string, kind: "prepared" | "live"): Promise<Fetched | Failure> {
  if (kind === "live") return fetchLine(text, kind);
  const hit = cache.get(text);
  if (hit) return hit;
  const p = fetchLine(text, kind).then((r) => {
    if ("failed" in r) cache.delete(text);
    return r;
  });
  cache.set(text, p as Promise<Fetched>);
  return p;
}

/**
 * Plays one line from the provider. Reports progress from the audio's own clock and its word timings,
 * then the end, then onDone. On any failure it calls `fallback` with the reason before anything played,
 * so the caller can say the same line another way. Cancelling stops the audio and reports nothing more.
 */
export function speakWithProvider(text: string, kind: "prepared" | "live", expectedMs: number, opts: { onDone: () => void; onProgress?: Progress; fallback: (reason: "provider" | "limit") => void }): () => void {
  let stopped = false;
  let audio: HTMLAudioElement | null = null;
  let raf = 0;
  let safety: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    clearTimeout(safety);
    opts.onProgress?.(END);
    opts.onDone();
  };
  void lineAudio(text, kind).then((r) => {
    if (stopped) return;
    if ("failed" in r) {
      stopped = true;
      opts.fallback(r.failed);
      return;
    }
    audio = new Audio(r.url);
    const tick = () => {
      if (stopped || !audio) return;
      const dur = Number.isFinite(audio.duration) ? audio.duration * 1000 : expectedMs;
      opts.onProgress?.(progressAt(text, r.words, audio.currentTime * 1000, dur));
      raf = requestAnimationFrame(tick);
    };
    audio.onended = finish;
    audio.onerror = () => {
      if (stopped) return;
      stopped = true;
      opts.fallback("provider");
    };
    opts.onProgress?.(0);
    // A browser that never ends the audio still moves on (the captions never wait for a stuck voice).
    safety = setTimeout(finish, expectedMs * 2 + 4000);
    audio
      .play()
      .then(() => (raf = requestAnimationFrame(tick)))
      .catch(() => {
        if (stopped) return;
        stopped = true;
        clearTimeout(safety);
        opts.fallback("provider");
      });
  });
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    clearTimeout(safety);
    audio?.pause();
  };
}
