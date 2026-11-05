# Accounts and keys the beta needs

Nov 4, 2026 · kept up to date by Claude Code with each step · for @lucky

Every key goes in `apps/web/.env.local` on the laptop (never committed; Claude never reads, prints or asks for it) and, for the hosted beta, in the host's project settings. Variable names are exact. Claude never creates an account, uses a key or calls a paid service: you create each account, set its spending limit first, then tell me it is ready.

Prices are estimates from search results on 2026-11-04, not yet checked on the providers' own pricing pages. Check them there before you rely on them.

## Summary

| Service | What it is for | Variables (in `apps/web/.env.local`) | Needed for | Estimated cost to try |
| --- | --- | --- | --- | --- |
| Anthropic | The live professor and the cheap router | `AILI_PROFESSOR_API_KEY`, `AILI_ROUTER_API_KEY` | Live AI (already set up on the laptop) | A few cents per turn; capped per session in `config/ai.json` |
| ElevenLabs | A candidate voice (text to speech, with timings) | `AILI_ELEVENLABS_API_KEY` | The blind voice pick | About $0.21 for 3 voices × 5 passages |
| Cartesia | A candidate voice (text to speech, with word timings) | `AILI_CARTESIA_API_KEY` | The blind voice pick | About $0.11 |
| OpenAI | A candidate voice, and a candidate for speech to text | `AILI_OPENAI_API_KEY` | The blind voice pick and the term check | About $0.04 (voice) + under $0.01 (check) |
| Deepgram | Candidate speech to text, with key-term prompting | `AILI_DEEPGRAM_API_KEY` | The term check | Under $0.02 |
| AssemblyAI | Candidate speech to text, with key terms | `AILI_ASSEMBLYAI_API_KEY` | The term check | Under $0.02 |
| Supabase | Accounts, sign-in, the waitlist, saved progress (Postgres) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Platform basics (part 5) | Free plan to start |
| Vercel | Hosting the beta | none in `.env.local`; the variables above go in the project's settings | Platform basics (part 5) | See the plan note below |

The voice pick and the term check refuse to run above the cap of $3 per script run (`config/speech.json`, approved Nov 4 2026). Together they are estimated at about $0.40.

Ask before each one: CLAUDE.md requires your approval before any account or paid plan is created and before any migration.

## Each service

### Anthropic (the professor and the router)
- **Variables:** `AILI_PROFESSOR_API_KEY`, `AILI_ROUTER_API_KEY` (they may hold the same key). Names come from `config/ai.json`.
- **Spending limit:** $50 per month (CLAUDE.md). `config/ai.json` → `provider_monthly_limit_set` now says $50 (written at your request, Nov 4 2026), but that record does not set anything on the provider: **set the same $50 limit on the provider's own website** (in the Anthropic Console, under the organization's limits or billing; or keep a prepaid balance of at most $50 with auto-reload off). Until you have, the record and the real limit differ.
- **Cost:** per token, from `config/ai.json`; each session is capped there too (`session_cap_micro_usd`).

### ElevenLabs (voice candidate)
- **Variable:** `AILI_ELEVENLABS_API_KEY` (create it in your profile's API keys).
- **Voice IDs:** open the Voices / Voice Library page, choose 2 or 3 clear English voices (North American, for the beta's focus), and copy each voice's ID. Put them in `config/speech.json` → the ElevenLabs candidate's `voices`, or send them to me.
- **Spending limit:** subscription plans come with a monthly character quota; turn off usage-based billing (overage) if the plan offers it, so the quota is the limit. If you can, give the key a character limit as well.
- **Cost to try:** 714 characters per voice; about $0.07 per voice at $0.10 per 1,000 characters.

### Cartesia (voice candidate)
- **Variable:** `AILI_CARTESIA_API_KEY`.
- **Voice IDs:** in the playground's voice library, choose 2 or 3 English voices and copy each one's ID (a long ID with dashes).
- **Spending limit:** plans are prepaid credits (about one credit per character). Start on the smallest plan and keep any automatic top-up off.
- **Cost to try:** about $0.04 per voice.

### OpenAI (voice candidate and speech-to-text candidate)
- **Variable:** `AILI_OPENAI_API_KEY`.
- **Voices:** OpenAI's voices are names, not IDs (listed in its text-to-speech guide). Choose 2 or 3. Its model page marks `gpt-4o-mini-tts` as deprecated: check which speech model replaces it, and I will update `config/speech.json`.
- **Spending limit:** in the platform settings, set a monthly budget or limit for the project or organization; prepaid credit with auto-recharge off is the simplest hard stop.
- **Cost to try:** about $0.015 per minute of speech; under $0.05 for the samples.
- **Note:** this voice gives no word timings, so cues would fall back to estimated timing with it.

### Deepgram (speech-to-text candidate)
- **Variable:** `AILI_DEEPGRAM_API_KEY`.
- **Spending limit:** new accounts usually start with free credit; check the console's billing page for a limit, and if there is none, keep auto top-up off.
- **Cost to try:** Nova-3 about $0.0043 per minute (pre-recorded), plus about $0.0013 per minute for key terms.

### AssemblyAI (speech-to-text candidate)
- **Variable:** `AILI_ASSEMBLYAI_API_KEY`.
- **Spending limit:** check the dashboard's billing page; I found no published key-term price. If there is no limit setting, keep a small prepaid balance with auto top-up off.
- **Cost to try:** about $0.37–0.45 per hour of audio.

### Supabase (accounts, waitlist, saved progress)
- **Variables:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public, safe in the browser), `SUPABASE_SERVICE_ROLE_KEY` (server only; never prefixed `NEXT_PUBLIC_`). Names are already in `apps/web/.env.example`.
- **Spending limit:** start on the free plan. On a paid plan, keep the spend cap on in the organization's billing settings.
- **Before use:** the data-protection questions (`docs/data-protection-questions.md`) and the data region; no migration without your approval.
- **Built locally first (Nov 5 2026):** the schema and row-level security are migration files in `supabase/migrations/`, tested against Supabase's local stack (Docker, on this laptop; no account). For the cloud project you will need: the project's URL and anon key (the two public variables), the service-role key (server only), a region chosen from the data-protection answers, email sign-in with confirmations on, and a minimum password length of 10 (as in `supabase/config.toml`). Applying the migrations to it (`supabase db push`) needs your approval, as does creating the invite codes there. In the cloud project, also turn **public sign-up off** (Authentication settings), as in `supabase/config.toml`: accounts are made only by the site's `/api/join`, which checks the invite code and uses `SUPABASE_SERVICE_ROLE_KEY` on the server for that one step.

### Vercel (hosting)
- **Variables:** none of its own in `.env.local`; every server variable above is set again in the project's environment settings (the server-only ones never with `NEXT_PUBLIC_`).
- **Plan note:** Vercel's free (Hobby) plan is meant for non-commercial use. Check whether a beta for a future paid product needs the Pro plan before you rely on Hobby.
- **Spending limit:** on Pro, use the spend management settings to set a cap.
- **Beta password:** `AILI_BETA_PASSWORD_SHA256`, server only: the SHA-256 of the beta password (not the password). With it set, every page asks for the password first (`/beta`); without it (development, test builds) the site is open. To make it: `printf '%s' 'the password' | sha256sum`, then paste only the hex part into the host's settings.

## What happens when a key is added

- **Voices:** fill the voice IDs, then `npm run voice:samples` (plan and estimate); with your go-ahead, `npm run voice:samples -- --yes` generates the samples and the blind listening page in `voice-samples/`.
- **Term check:** `npm run voice:stt-check -- --tts <provider>:<voice id>` (plan); with `--yes` it runs and writes `voice-samples/stt-report.md`.
- **Until then:** the app uses the browser's own voice and recognition, and says so.
- **Using a provider voice in the app:** set `tts` in `config/speech.json` (provider, model, voice). Each session may use 10 minutes of synthesized voice (`session_limit_seconds`, proposed; cached prepared lines do not count); past that, and on any provider failure, the page says so and uses the browser's voice. Prepared lines are synthesized once and cached in `.speech-cache/` (git-ignored); a host with a read-only disk keeps them in memory only, so the hosted beta will need storage for that cache (part 5).
