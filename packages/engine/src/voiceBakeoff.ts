import type { SpeechConfig, SttCandidate, TtsCandidate } from "@aili/schemas";

// The blind voice pick and the speech-to-text term check (V1 part 2): what a run would generate and
// cost, the blind labels, the listening page and the term scoring. Pure functions; the scripts in
// packages/engine/scripts call the services (only with keys, under the cap, and with --yes).

export interface Passage {
  id: string;
  text: string;
}

export interface VoiceItem {
  candidate: TtsCandidate;
  voice: string;
}

/** Every listed voice of every candidate; a candidate with no voices yet is reported, not used. */
export function voicePlan(config: SpeechConfig): { voices: VoiceItem[]; missing: string[] } {
  const voices = config.candidates.tts.flatMap((c) => c.voices.map((voice) => ({ candidate: c, voice })));
  const missing = config.candidates.tts.filter((c) => c.voices.length === 0).map((c) => c.provider);
  return { voices, missing };
}

/** Micro-USD for `chars` characters at a candidate's price (rounded up). */
export const ttsCost = (c: TtsCandidate, chars: number) => Math.ceil((chars * c.price_micro_usd_per_1k_chars) / 1000);
/** Micro-USD for `seconds` of audio at a candidate's price (rounded up). */
export const sttCost = (c: SttCandidate, seconds: number) => Math.ceil((seconds * c.price_micro_usd_per_minute) / 60);

/** The estimated cost of reading every passage with every voice, per provider and in all. */
export function sampleEstimate(voices: readonly VoiceItem[], passages: readonly Passage[]) {
  const chars = passages.reduce((n, p) => n + p.text.length, 0);
  const byProvider: Record<string, number> = {};
  for (const v of voices) byProvider[v.candidate.provider] = (byProvider[v.candidate.provider] ?? 0) + ttsCost(v.candidate, chars);
  return { charsPerVoice: chars, byProvider, total: Object.values(byProvider).reduce((a, b) => a + b, 0) };
}

export const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(micro < 10_000 ? 4 : 2)}`;

/** A, B, C … Z, then AA, AB … */
export const label = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : label(Math.floor(i / 26) - 1) + label(i % 26));

/** Shuffles a copy (Fisher–Yates) with the given random source, so labels never follow providers. */
export function shuffled<T>(xs: readonly T[], random: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** The blind key: which label is which voice. Kept in its own file the page never loads. */
export function blindLabels(voices: readonly VoiceItem[], random: () => number) {
  return shuffled(voices, random).map((v, i) => ({ label: label(i), provider: v.candidate.provider, model: v.candidate.model, voice: v.voice }));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The listening page: each passage with every label's recording (labels in a fresh order per passage,
 * so position does not favour one), ratings for naturalness, clarity and pronunciation per label, a
 * favourite, and a button that copies the picks as JSON. No provider or voice name appears anywhere.
 */
export function listeningPage(passages: readonly Passage[], labels: readonly string[], fileFor: (label: string, passage: string) => string, random: () => number): string {
  const rows = passages
    .map((p) => {
      const players = shuffled(labels, random)
        .map((l) => `<li><span class="l">${esc(l)}</span> <audio controls preload="none" src="${esc(fileFor(l, p.id))}"></audio></li>`)
        .join("");
      return `<section><h2>${esc(p.id)}</h2><p class="t">${esc(p.text)}</p><ul>${players}</ul></section>`;
    })
    .join("");
  const rating = (l: string, what: string) => `<label>${what} <select data-l="${esc(l)}" data-k="${what.toLowerCase()}"><option value="">–</option>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label>`;
  const scores = labels
    .map((l) => `<tr><th scope="row">${esc(l)}</th><td>${rating(l, "Naturalness")}</td><td>${rating(l, "Clarity")}</td><td>${rating(l, "Pronunciation")}</td><td><input data-l="${esc(l)}" data-k="notes" aria-label="Notes on ${esc(l)}"></td></tr>`)
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Blind voice pick</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;background:#F5F1EB;color:#282724}section{margin:1.5rem 0;padding:1rem;background:#FFFDFA;border:1px solid #8a8378;border-radius:8px}.t{font-style:italic}ul{list-style:none;padding:0}li{display:flex;align-items:center;gap:.75rem;margin:.4rem 0}.l{font-weight:700;width:2rem}table{border-collapse:collapse;width:100%}td,th{padding:.3rem;border-bottom:1px solid #ddd;text-align:left}button{background:#A7482F;color:#FFFDFA;border:0;border-radius:999px;padding:.6rem 1.2rem;font:inherit;min-height:44px}</style></head><body>
<h1>Blind voice pick</h1><p>Every voice reads the same five passages. The letters are random: nothing on this page says which provider or voice is which. Listen, rate each letter 1–5, pick a favourite, then copy your picks and send them back. Don't open key.json until you have.</p>
${rows}
<section><h2>Your picks</h2><table><thead><tr><th>Voice</th><th>Naturalness</th><th>Clarity</th><th>Pronunciation</th><th>Notes</th></tr></thead><tbody>${scores}</tbody></table>
<p><label>Favourite <select id="fav"><option value="">–</option>${labels.map((l) => `<option>${esc(l)}</option>`).join("")}</select></label></p>
<p><button type="button" id="copy">Copy my picks</button> <span id="done" role="status"></span></p></section>
<script>
const K="aili-voice-picks";const all=()=>[...document.querySelectorAll("[data-l]")];
try{const s=JSON.parse(localStorage.getItem(K)||"{}");all().forEach(e=>{const v=s[e.dataset.l+"/"+e.dataset.k];if(v)e.value=v});if(s.fav)fav.value=s.fav}catch{}
const read=()=>{const o={fav:fav.value};all().forEach(e=>{if(e.value)o[e.dataset.l+"/"+e.dataset.k]=e.value});return o};
document.addEventListener("change",()=>{try{localStorage.setItem(K,JSON.stringify(read()))}catch{}});
copy.onclick=async()=>{const t=JSON.stringify(read(),null,2);try{await navigator.clipboard.writeText(t);done.textContent="Copied."}catch{done.textContent="Copy failed: select and copy this instead: "+t}};
</script></body></html>`;
}

export interface Phrase {
  id: string;
  text: string;
  /** Words the transcript must contain; "a|b" accepts either. */
  must_hear: string[];
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim()} `;

/** Which of a phrase's words a transcript heard (case and punctuation ignored). */
export function scorePhrase(p: Phrase, transcript: string): { pass: boolean; missed: string[] } {
  const t = norm(transcript);
  const missed = p.must_hear.filter((w) => !w.split("|").some((alt) => t.includes(norm(alt))));
  return { pass: missed.length === 0, missed };
}
