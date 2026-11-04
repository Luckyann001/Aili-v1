import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SpeechConfig } from "@aili/schemas";
import { createSpeechToText, createTextToSpeech, scorePhrase, sttCost, usd, type Phrase } from "../src/index";
import { args, readJson, repoRoot } from "./lib";

// THE SPEECH-TO-TEXT TERM CHECK (V1 part 2): each candidate in config/speech.json transcribes our
// technical terms and commands (content/voice/stt-check.json), with and without key-term prompting.
// The clips: Lucky's own recordings in voice-samples/stt-recordings/<phrase id>.(wav|mp3|webm), and,
// with --tts <provider>:<voice id>, each phrase read by that voice (generated once, then reused).
//
// Without --yes: the plan and the estimated cost only; nothing is called. With --yes it refuses unless
// every key is set (apps/web/.env.local, read by node; never printed) and the estimate is under the
// cap. Report: voice-samples/stt-report.md (git-ignored).

const root = repoRoot();
const a = args();
const config = SpeechConfig.parse(readJson(join(root, "config", "speech.json")));
const phrases: Phrase[] = readJson(join(root, "content", "voice", "stt-check.json")).phrases;
const recDir = join(root, "voice-samples", "stt-recordings");
const ttsDir = join(root, "voice-samples", "stt-tts");
const MIME: Record<string, string> = { wav: "audio/wav", mp3: "audio/mpeg", webm: "audio/webm" };
const recordings = existsSync(recDir) ? readdirSync(recDir).filter((f) => f.split(".")[0]! in Object.fromEntries(phrases.map((p) => [p.id, 1]))) : [];
const ttsArg = typeof a.tts === "string" ? a.tts : null;
const clipsPerSource = phrases.length;
const clips = recordings.length + (ttsArg ? clipsPerSource : 0);
const SECONDS_PER_CLIP = 3; // an estimate: each phrase is one short sentence
const runs = config.candidates.stt.map((c) => ({ c, micro: sttCost(c, clips * SECONDS_PER_CLIP * 2) })); // with and without terms
const total = runs.reduce((n, r) => n + r.micro, 0);

console.log(`Term check: ${phrases.length} phrases; clips: ${recordings.length} recordings${ttsArg ? `, ${clipsPerSource} read by ${ttsArg.split(":")[0]}` : ""}.`);
for (const r of runs) console.log(`  ${r.c.provider} ${r.c.model}: about ${usd(r.micro)} (${r.c.terms === "keyterms" ? "key-term prompting" : r.c.terms === "prompt" ? "terms in a prompt" : "no term prompting"})`);
console.log(`  estimated total: ${usd(total)} (cap ${usd(config.sample_cap_micro_usd)}; prices from config/speech.json, estimates)`);
const refuse: string[] = [];
if (clips === 0) refuse.push("no clips: add recordings to voice-samples/stt-recordings/ or pass --tts <provider>:<voice id>");
for (const env of [...new Set(config.candidates.stt.map((c) => c.api_key_env))]) if (!process.env[env]?.trim()) refuse.push(`${env} is not set in apps/web/.env.local`);
if (total > config.sample_cap_micro_usd) refuse.push("the estimate is over the cap");
if (!a.yes) {
  console.log("\nPlan only: nothing was sent. Run again with --yes to run the check.");
  for (const r of refuse) console.log(`  (it would refuse: ${r})`);
  process.exit(0);
}
if (refuse.length) {
  for (const r of refuse) console.error(`Refused: ${r}`);
  process.exit(1);
}

const audio: Array<{ phrase: Phrase; source: string; data: Uint8Array; mime: string }> = [];
for (const f of recordings) {
  const ext = f.split(".").pop()!;
  audio.push({ phrase: phrases.find((p) => p.id === f.split(".")[0])!, source: "recording", data: readFileSync(join(recDir, f)), mime: MIME[ext] ?? "audio/wav" });
}
if (ttsArg) {
  const [provider, voice] = ttsArg.split(":");
  const candidate = config.candidates.tts.find((c) => c.provider === provider);
  if (!candidate || !voice) throw new Error(`--tts takes <provider>:<voice id>, with a provider from config/speech.json`);
  const tts = createTextToSpeech(candidate, process.env);
  mkdirSync(ttsDir, { recursive: true });
  for (const p of phrases) {
    const r = await tts.synthesize(p.text, voice);
    writeFileSync(join(ttsDir, `${p.id}.${r.mime === "audio/wav" ? "wav" : "mp3"}`), r.audio);
    audio.push({ phrase: p, source: provider!, data: r.audio, mime: r.mime });
  }
}

const lines = ["# Speech-to-text term check", "", `Run ${new Date().toISOString()}. A phrase passes when every required word is heard.`, ""];
for (const { c } of runs) {
  const stt = createSpeechToText(c, process.env);
  for (const terms of [true, false]) {
    let pass = 0;
    const rows: string[] = [];
    for (const x of audio) {
      const t = await stt.transcribe(x.data, x.mime, terms ? config.keyterms : []);
      const s = scorePhrase(x.phrase, t.text);
      if (s.pass) pass++;
      rows.push(`| ${x.phrase.id} | ${x.source} | ${t.text.replace(/\|/g, "/")} | ${s.pass ? "Pass" : `Missed: ${s.missed.join(", ")}`} |`);
    }
    lines.push(`## ${c.provider} ${c.model}, ${terms ? "with our terms" : "without terms"}: ${pass} of ${audio.length}`, "", "| Phrase | Clip | Heard | Result |", "| --- | --- | --- | --- |", ...rows, "");
    console.log(`  ${c.provider} ${terms ? "with" : "without"} terms: ${pass} of ${audio.length}`);
  }
}
writeFileSync(join(root, "voice-samples", "stt-report.md"), lines.join("\n"));
console.log(`\nReport: voice-samples/stt-report.md`);
