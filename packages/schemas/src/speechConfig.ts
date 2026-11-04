import { z } from "zod";

// config/speech.json (V1 part 2, voice): which speech-to-text and text-to-speech services the app
// uses, the candidates for the blind voice pick and the term check, their prices and the cap on what
// generating samples may spend. Configuration, never hard-coded (CLAUDE.md). Prices are integer
// micro-USD; api_key_env is the NAME of a server-only variable in apps/web/.env.local, never a key.

const MicroUsd = z.number().int("must be a whole number of micro-USD").nonnegative("must not be negative");
const KeyEnv = z.string().regex(/^AILI_[A-Z0-9_]+_API_KEY$/, "api_key_env is a variable NAME like AILI_ELEVENLABS_API_KEY, never a key");

/** A provider's ID as the engine's adapters name it (packages/engine/src/providers/speech.ts); provider names live there only. */
const ProviderId = z.string().regex(/^[a-z][a-z0-9-]*$/, "a provider ID, lowercase");
const TtsProviderId = ProviderId;
const SttProviderId = ProviderId;

export const TtsCandidate = z
  .object({
    provider: TtsProviderId,
    model: z.string().min(1),
    /** Voice IDs as the provider lists them; filled from the provider's own voice list once the account exists (never invented). */
    voices: z.array(z.string().min(1)).max(3),
    api_key_env: KeyEnv,
    /** Price per 1,000 characters of text, for the cost estimate before anything is generated. */
    price_micro_usd_per_1k_chars: MicroUsd,
    pricing_status: z.string().min(1),
    /** Word or character timings for the cue scheduler: from the service itself, or none (would need alignment). */
    timings: z.enum(["words", "characters", "none"]),
  })
  .strict();
export type TtsCandidate = z.infer<typeof TtsCandidate>;

export const SttCandidate = z
  .object({
    provider: SttProviderId,
    model: z.string().min(1),
    api_key_env: KeyEnv,
    price_micro_usd_per_minute: MicroUsd,
    pricing_status: z.string().min(1),
    /** How the service takes our terms: key-term prompting, a free-text prompt, or none. */
    terms: z.enum(["keyterms", "prompt", "none"]),
  })
  .strict();
export type SttCandidate = z.infer<typeof SttCandidate>;

export const SpeechConfig = z
  .object({
    _about: z.string().optional(),
    /** What the app uses now. "browser": the browser's own speech (the fallback that stays). */
    tts: z.object({ provider: TtsProviderId, model: z.string().nullable(), voice: z.string().nullable() }).strict(),
    stt: z.object({ provider: SttProviderId, model: z.string().nullable() }).strict(),
    /** Terms the speech-to-text check (and later, live recognition) is prompted with. */
    keyterms: z.array(z.string().min(1)).max(100),
    candidates: z.object({ tts: z.array(TtsCandidate), stt: z.array(SttCandidate) }).strict(),
    /** Seconds of provider voice one session may use (synthesized, not cached); past it, the browser's voice. */
    session_limit_seconds: z.number().int().positive(),
    session_limit_status: z.string().min(1),
    /** The most that one run of the sample or check scripts may spend, all providers together. */
    sample_cap_micro_usd: MicroUsd,
    sample_cap_status: z.string().min(1),
  })
  .strict();
export type SpeechConfig = z.infer<typeof SpeechConfig>;
