// The stage director's cue scheduler (V1 slice 2, Nov 2 2026): a cue fires when its word of the sentence
// is spoken. Progress through a sentence is a character index, from whatever the voice can tell:
// the browser's word events now, an estimate from the elapsed time when muted or when the browser
// sends none, a paid voice's word timings later (same interface). Any cue still waiting fires when the
// sentence ends, so none is ever lost; after an interrupt nothing more fires (the caller stops calling).

/** Where a cue word starts in its sentence, as the validators check it (one function for both sides). */
export { cueIndexOf as cueIndex } from "@aili/engine";

export interface Cue {
  /** Fires when this character of the sentence is reached (0: as the sentence starts). */
  at: number;
  fire: () => void;
}

/** Progress for one sentence; `END` is the sentence's end (fires everything still waiting). */
export const END = Number.POSITIVE_INFINITY;
export type Progress = (charIndex: number) => void;

/** A sentence's cues, fired in order as progress reaches each one, each exactly once. */
export function scheduleCues(cues: readonly Cue[]): Progress {
  const pending = [...cues].sort((a, b) => a.at - b.at);
  return (charIndex) => {
    while (pending.length && pending[0]!.at <= charIndex) pending.shift()!.fire();
  };
}

/**
 * The estimate when no word timings arrive: the share of the sentence's expected time that has passed,
 * as a character index. Speech runs at a steady rate, so this is close enough for a cue on one word.
 */
export const estimatedIndex = (text: string, elapsedMs: number, expectedMs: number) =>
  expectedMs <= 0 ? text.length : Math.floor((Math.min(1, elapsedMs / expectedMs)) * text.length);
