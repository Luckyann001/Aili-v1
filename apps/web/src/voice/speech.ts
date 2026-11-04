import { SPEECH_OUTPUT } from "./config";
import { END, estimatedIndex, type Progress } from "./cueScheduler";
import { fallBack, outputMode, speakWithProvider } from "./speechOutput";

// Aili's spoken voice through the browser's speechSynthesis. Captions never depend on it:
// each segment also has a timer, so captions advance when muted, when synthesis is missing,
// or when a browser never fires `end`.

const MS_PER_WORD = 380;
export const estimateMs = (text: string) => Math.max(1500, text.split(/\s+/).length * MS_PER_WORD);

export const isSpeechOutputSupported = () =>
  SPEECH_OUTPUT === "browser" && typeof window !== "undefined" && "speechSynthesis" in window;

/** How often the estimated progress through a segment is reported (when no word events arrive). */
const PROGRESS_TICK_MS = 100;

/**
 * Speaks one segment (unless muted) and calls onDone once, on `end`, `error` or timeout. `onProgress`
 * (the cue scheduler) hears how far through the text the voice is: the browser's word events, or an
 * estimate from the elapsed time when muted or when the browser sends none; and the end, just before
 * onDone. Cancelling (an interrupt) reports nothing more.
 */
export function speakSegment(text: string, opts: { muted: boolean; lang: string; onDone: () => void; onProgress?: Progress; kind?: "prepared" | "live" }): () => void {
  // Aili's own voice from the provider when configured (V1 part 2); on failure this same line goes
  // down the chain (the browser's voice, then captions only), and the learner is told why.
  if (!opts.muted && outputMode() === "provider") {
    let cancel = speakWithProvider(text, opts.kind ?? "live", estimateMs(text), {
      onDone: opts.onDone,
      onProgress: opts.onProgress,
      fallback: (reason) => {
        fallBack(reason, isSpeechOutputSupported());
        cancel = browserSegment(text, opts);
      },
    });
    return () => cancel();
  }
  if (!opts.muted && SPEECH_OUTPUT === "browser" && outputMode() === "browser" && !isSpeechOutputSupported() && typeof window !== "undefined") fallBack("provider", false);
  return browserSegment(text, opts);
}

/** The browser's own voice (or, muted or without one, the captions' timer alone). */
function browserSegment(text: string, opts: { muted: boolean; lang: string; onDone: () => void; onProgress?: Progress }): () => void {
  let finished = false;
  let wordEvents = false;
  const t0 = Date.now();
  const expected = estimateMs(text);
  const stop = () => {
    finished = true;
    clearTimeout(timer);
    clearInterval(tick);
  };
  const finish = () => {
    if (finished) return;
    stop();
    opts.onProgress?.(END);
    opts.onDone();
  };
  const speaking = !opts.muted && isSpeechOutputSupported();
  const timer = setTimeout(finish, expected + (speaking ? 2000 : 0));
  const tick = setInterval(() => {
    if (!finished && !wordEvents) opts.onProgress?.(estimatedIndex(text, Date.now() - t0, expected));
  }, PROGRESS_TICK_MS);
  opts.onProgress?.(0);
  if (speaking) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = opts.lang;
    u.onend = finish;
    u.onerror = finish;
    u.onboundary = (e) => {
      if (finished || e.name !== "word") return;
      wordEvents = true;
      opts.onProgress?.(e.charIndex);
    };
    window.speechSynthesis.speak(u);
  }
  return stop;
}

export function cancelSpeech(): void {
  if (isSpeechOutputSupported()) window.speechSynthesis.cancel();
}
