import { randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SpeechConfig } from "@aili/schemas";
import { blindLabels, createTextToSpeech, listeningPage, sampleEstimate, usd, voicePlan, type Passage } from "../src/index";
import { args, readJson, repoRoot } from "./lib";

// THE BLIND VOICE PICK (V1 part 2): every candidate voice in config/speech.json reads the five passages
// in content/voice/passages.json. Files are labelled A, B, C … in a random order; the key (which letter
// is which voice) goes in key.json, which the listening page never loads.
//
// Without --yes it only prints the plan and the estimated cost; nothing is called. With --yes it
// refuses unless every voice ID is listed, every key is set (apps/web/.env.local, read by node; never
// printed) and the estimate is under sample_cap_micro_usd. Output: voice-samples/<run>/ (git-ignored).

const root = repoRoot();
const a = args();
const config = SpeechConfig.parse(readJson(join(root, "config", "speech.json")));
const passages: Passage[] = readJson(join(root, "content", "voice", "passages.json")).passages;
const { voices, missing } = voicePlan(config);
const est = sampleEstimate(voices, passages);

console.log(`Blind voice pick: ${passages.length} passages (${est.charsPerVoice} characters per voice), ${voices.length} voices.`);
for (const [p, micro] of Object.entries(est.byProvider)) console.log(`  ${p}: about ${usd(micro)}`);
console.log(`  estimated total: ${usd(est.total)} (cap ${usd(config.sample_cap_micro_usd)}; prices from config/speech.json, estimates)`);
const refuse: string[] = [];
if (missing.length) refuse.push(`no voice IDs listed yet for: ${missing.join(", ")} (fill candidates.tts[].voices in config/speech.json from each provider's voice list)`);
for (const env of [...new Set(config.candidates.tts.map((c) => c.api_key_env))]) if (!process.env[env]?.trim()) refuse.push(`${env} is not set in apps/web/.env.local`);
if (est.total > config.sample_cap_micro_usd) refuse.push(`the estimate is over the cap`);
if (!a.yes) {
  console.log("\nPlan only: nothing was generated. Run again with --yes to generate the samples.");
  for (const r of refuse) console.log(`  (it would refuse: ${r})`);
  process.exit(0);
}
if (refuse.length) {
  for (const r of refuse) console.error(`Refused: ${r}`);
  process.exit(1);
}

const random = () => randomInt(0, 2 ** 32) / 2 ** 32;
const key = blindLabels(voices, random);
const run = new Date().toISOString().replace(/[:.]/g, "-");
const dir = join(root, "voice-samples", run);
mkdirSync(dir, { recursive: true });
const files: Record<string, string> = {};
const timings: Record<string, unknown> = {};
for (const k of key) {
  const candidate = config.candidates.tts.find((c) => c.provider === k.provider && c.model === k.model)!;
  const tts = createTextToSpeech(candidate, process.env);
  for (const p of passages) {
    const r = await tts.synthesize(p.text, k.voice);
    const file = `${k.label}-${p.id}.${r.mime === "audio/wav" ? "wav" : "mp3"}`;
    writeFileSync(join(dir, file), r.audio);
    files[`${k.label}/${p.id}`] = file;
    timings[file] = r.words;
    console.log(`  ${file}`);
  }
}
writeFileSync(join(dir, "key.json"), JSON.stringify(key, null, 2));
writeFileSync(join(dir, "timings.json"), JSON.stringify(timings, null, 2));
writeFileSync(join(dir, "index.html"), listeningPage(passages, key.map((k) => k.label), (l, p) => files[`${l}/${p}`]!, random));
console.log(`\nDone. Open ${join(dir, "index.html")} in a browser to listen and pick. Don't open key.json until you have.`);
